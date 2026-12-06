-- Slate: record what ACTUALLY happened on a task, separately from the plan.
-- Run once in the Supabase SQL Editor of the project (SQL Editor > New query > paste all > Run).
-- Safe to run again: it uses "if not exists" and replaces the rule and the trigger rather than duplicating them.
--
-- A task now carries five dates. THE PLAN (what you intend):
--   start_date      optional, the day you mean to begin
--   tentative_date  optional, your own target for finishing
--   fixed_date      required, the commitment
-- WHAT HAPPENED (you type these; they are a record and nothing is scored against them):
--   started_on      optional, the day you actually began
--   finished_on     optional, the day you actually finished
-- AND, set for you:
--   completed_on    the DATE the task was marked Completed. UNCHANGED, and still the only date the on-time
--                   score uses - Arnav chose on 2026-12-06 to keep scoring by when the task was marked done.
--   submitted_at    the DATE AND TIME it was marked Completed. completed_on has no clock; this does.
--
-- Existing tasks get NULL for all three new columns, so nothing already saved changes.

alter table public.tasks add column if not exists started_on   date;
alter table public.tasks add column if not exists finished_on  date;
alter table public.tasks add column if not exists submitted_at timestamptz;

-- If both are filled in, you cannot have finished before you began. Either being NULL is fine.
alter table public.tasks drop constraint if exists tasks_started_before_finished;
alter table public.tasks add constraint tasks_started_before_finished
  check (started_on is null or finished_on is null or started_on <= finished_on);

-- submitted_at is stamped by the DATABASE, not the app: the app changes a task's status in three different
-- places (the card button, the EOD pop-up and the Edit pop-up), and a trigger cannot be forgotten in one of them.
create or replace function public.stamp_submitted_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- INSERT is handled on its own because there is NO `old` row then, and reading `old.status` during an insert
  -- can fail with "record old is not assigned yet", which would stop any task being added.
  if tg_op = 'INSERT' then
    if new.status = 'completed' then
      new.submitted_at = coalesce(new.submitted_at, now());
    else
      new.submitted_at = null;
    end if;
  elsif new.status = 'completed' and old.status is distinct from 'completed' then
    -- Just became Completed: record the moment, unless something already set one.
    new.submitted_at = coalesce(new.submitted_at, now());
  elsif new.status <> 'completed' then
    -- Reopened: the old timestamp would be misleading, so clear it.
    new.submitted_at = null;
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_stamp_submitted_at on public.tasks;
create trigger tasks_stamp_submitted_at
  before insert or update of status on public.tasks
  for each row execute function public.stamp_submitted_at();

-- A trigger helper must not be callable as an API function.
revoke execute on function public.stamp_submitted_at() from public, anon, authenticated;
