-- Slate: an optional START DATE on a task - the day you plan to pick it up.
-- Run once in the Supabase SQL Editor of the project (SQL Editor > New query > paste all > Run).
-- Safe to run again: it uses "if not exists" and drops the rule before adding it.
--
-- The three dates on a task, in the order they happen:
--   start_date      OPTIONAL. The day you intend to begin. Nothing is judged against it; it is a plan, not a promise.
--   tentative_date  OPTIONAL. Your own target for finishing.
--   fixed_date      REQUIRED. The committed deadline, and the only one the on-time score is measured against.
--
-- Existing tasks get NULL, which means "no start date set", so nothing already saved is affected.

alter table public.tasks add column if not exists start_date date;

-- You cannot plan to begin a task after the day it is already due. NULL is always allowed.
alter table public.tasks drop constraint if exists tasks_start_before_fixed;
alter table public.tasks add constraint tasks_start_before_fixed
  check (start_date is null or start_date <= fixed_date);
