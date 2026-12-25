-- Situation and daily lessons. Server-only: the API checks ownership and writes with the service
-- role, so a browser session can neither read another learner's situation nor edit its own results.
create table if not exists learn_chinese.lessons (
  id uuid primary key,
  user_id uuid not null,
  kind text not null check (kind in ('daily', 'situation')),
  lesson_date date,
  lesson_json jsonb not null,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'daily') = (lesson_date is not null))
);

create index if not exists lessons_user_updated_idx
  on learn_chinese.lessons (user_id, updated_at desc);

-- A double tap, or two devices, can never start two lessons for the same day.
create unique index if not exists lessons_user_daily_idx
  on learn_chinese.lessons (user_id, lesson_date) where kind = 'daily';

alter table learn_chinese.lessons enable row level security;
revoke all on learn_chinese.lessons from public, anon, authenticated;
grant all privileges on learn_chinese.lessons to service_role;
