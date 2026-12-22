-- R04 (#62): one shared meter for every paid model call. Server-only: the browser never reads
-- or writes these tables. Amounts are integer micro-USD, so sums never drift.
create table if not exists learn_chinese.spend_reservations (
  operation_key uuid primary key,
  user_id uuid not null,
  billing_day date not null,
  purpose text not null,
  reserved_micros bigint not null check (reserved_micros > 0),
  -- Null until settled. An unsettled or expired reservation counts at its full amount.
  charged_micros bigint check (charged_micros >= 0),
  status text not null default 'reserved' check (status in ('reserved', 'settled', 'released', 'unknown')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  settled_at timestamptz
);
create index if not exists spend_reservations_user_day_idx
  on learn_chinese.spend_reservations (user_id, billing_day);
create index if not exists spend_reservations_outstanding_idx
  on learn_chinese.spend_reservations (user_id, expires_at) where status = 'reserved';

-- Server-wide stop. Set stopped = true to refuse every new paid call at once.
create table if not exists learn_chinese.spend_controls (
  singleton integer primary key default 1 check (singleton = 1),
  stopped boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into learn_chinese.spend_controls (singleton) values (1) on conflict (singleton) do nothing;

alter table learn_chinese.spend_reservations enable row level security;
alter table learn_chinese.spend_controls enable row level security;
revoke all on learn_chinese.spend_reservations, learn_chinese.spend_controls from public, anon, authenticated;
grant all privileges on learn_chinese.spend_reservations, learn_chinese.spend_controls to service_role;

-- Atomically admit or refuse one paid call. The transaction lock serialises a learner's requests
-- across sessions and server instances. p_dry_run checks for room without reserving it.
create or replace function learn_chinese.reserve_spend(
  p_operation_key uuid,
  p_user_id uuid,
  p_purpose text,
  p_amount_micros bigint,
  p_daily_limit_micros bigint,
  p_max_concurrent integer,
  p_ttl_seconds integer,
  p_dry_run boolean default false
) returns text
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz;
  v_day date;
  v_stopped boolean;
  v_active bigint;
  v_committed bigint;
begin
  if p_amount_micros is null or p_amount_micros <= 0
    or p_daily_limit_micros is null or p_daily_limit_micros <= 0
    or p_max_concurrent is null or p_max_concurrent <= 0
    or p_ttl_seconds is null or p_ttl_seconds <= 0 then
    raise exception 'invalid spend reservation';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('learn_chinese.spend:' || p_user_id::text, 0)
  );
  -- Read the clock after waiting for the lock, so a queued request uses the right UTC day.
  v_now := pg_catalog.clock_timestamp();
  v_day := (v_now at time zone 'UTC')::date;

  select stopped into v_stopped from learn_chinese.spend_controls where singleton = 1;
  if v_stopped is distinct from false then return 'stopped'; end if;

  -- An operation key buys one dispatch, whatever happened to its reservation since.
  if exists (select 1 from learn_chinese.spend_reservations where operation_key = p_operation_key) then
    return 'duplicate';
  end if;

  select count(*) into v_active from learn_chinese.spend_reservations
    where user_id = p_user_id and status = 'reserved' and expires_at > v_now;
  if v_active >= p_max_concurrent then return 'concurrency'; end if;

  select coalesce(sum(coalesce(charged_micros, reserved_micros)), 0) into v_committed
    from learn_chinese.spend_reservations
    where user_id = p_user_id and billing_day = v_day;
  if v_committed + p_amount_micros > p_daily_limit_micros then return 'limit'; end if;

  if not p_dry_run then
    insert into learn_chinese.spend_reservations
      (operation_key, user_id, billing_day, purpose, reserved_micros, created_at, expires_at)
    values
      (p_operation_key, p_user_id, v_day, p_purpose, p_amount_micros, v_now,
       v_now + pg_catalog.make_interval(secs => p_ttl_seconds));
  end if;
  return 'admitted';
end
$$;

-- Settle once. A repeated receipt changes nothing and returns false. A null charge means the
-- outcome is unknown, so the full reservation stands. A late receipt may correct an expired one.
create or replace function learn_chinese.settle_spend(
  p_operation_key uuid,
  p_charged_micros bigint
) returns boolean
language plpgsql
volatile
security invoker
set search_path = ''
as $$
begin
  update learn_chinese.spend_reservations
  set charged_micros = coalesce(p_charged_micros, reserved_micros),
      status = case when p_charged_micros is null then 'unknown'
                    when p_charged_micros = 0 then 'released'
                    else 'settled' end,
      settled_at = pg_catalog.clock_timestamp()
  where operation_key = p_operation_key and status = 'reserved';
  return found;
end
$$;

revoke all on function learn_chinese.reserve_spend(uuid, uuid, text, bigint, bigint, integer, integer, boolean) from public, anon, authenticated;
revoke all on function learn_chinese.settle_spend(uuid, bigint) from public, anon, authenticated;
grant execute on function learn_chinese.reserve_spend(uuid, uuid, text, bigint, bigint, integer, integer, boolean) to service_role;
grant execute on function learn_chinese.settle_spend(uuid, bigint) to service_role;
