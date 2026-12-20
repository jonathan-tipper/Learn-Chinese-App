-- R03 (#61): give each billable attempt an immutable identity so a repeated write of the same
-- chat-turn attempt is recorded once. Additive and safe to re-run. Rows written before this
-- migration, and runs outside a chat turn, keep a null run_id; NULLs never conflict.
alter table learn_chinese.agent_runs
  add column if not exists run_id uuid,
  add column if not exists attempt int;

create unique index if not exists agent_runs_run_node_attempt_key
  on learn_chinese.agent_runs (run_id, node_name, attempt);
