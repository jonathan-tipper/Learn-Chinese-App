-- Count each learner's spend limit over the calendar month (UTC) instead of the day.
-- Only the function changes: recorded spending, the stop switch and settle_spend stay as they are.
-- Postgres cannot rename a parameter in place, so the function is dropped and created again.
drop function if exists learn_chinese.reserve_spend(uuid, uuid, text, bigint, bigint, integer, integer, boolean);

create function learn_chinese.reserve_spend(
  p_operation_key uuid,
  p_user_id uuid,
  p_purpose text,
  p_amount_micros bigint,
  p_monthly_limit_micros bigint,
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
  v_month date;
  v_stopped boolean;
  v_active bigint;
  v_committed bigint;
begin
  if p_amount_micros is null or p_amount_micros <= 0
    or p_monthly_limit_micros is null or p_monthly_limit_micros <= 0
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
  v_month := pg_catalog.date_trunc('month', v_now at time zone 'UTC')::date;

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
    where user_id = p_user_id and billing_day >= v_month and billing_day < (v_month + interval '1 month')::date;
  if v_committed + p_amount_micros > p_monthly_limit_micros then return 'limit'; end if;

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

revoke all on function learn_chinese.reserve_spend(uuid, uuid, text, bigint, bigint, integer, integer, boolean) from public, anon, authenticated;
grant execute on function learn_chinese.reserve_spend(uuid, uuid, text, bigint, bigint, integer, integer, boolean) to service_role;
