-- Slate: rename the stored status codes so the database reads the same as the app.
--   todo    -> pending
--   waiting -> uat
--   done    -> completed
--   progress is unchanged.
-- Run ONCE in the Supabase SQL Editor of the project (SQL Editor > New query > paste all > Run).
--
-- ORDER MATTERS. The old check rules would reject the new words, so the rules come off first, then the rows are
-- rewritten, then the rules go back on with the new words. It all runs in ONE transaction: if any step fails,
-- nothing changes and you can run it again safely.
--
-- IMPORTANT: run this and deploy the matching app version together. An old app sends 'todo' and the new rule
-- rejects it; a new app sends 'pending' and the old rule rejects it. Reading is unaffected either way, so the
-- only gap is saving, and it lasts as long as you take.

begin;

-- 1. Take the old rules off, including the one tying 'done' to the completed date.
alter table public.tasks        drop constraint if exists tasks_status_check;
alter table public.tasks        drop constraint if exists tasks_done_has_completed_on;
alter table public.eod_updates  drop constraint if exists eod_updates_status_after_check;

-- 2. The column default still says 'todo'; drop it while the rows are rewritten.
alter table public.tasks alter column status drop default;

-- 2b. If the "marked completed" timestamp trigger exists (supabase/add-actual-dates.sql), switch it off while the
-- words are rewritten. Otherwise it sees each old task "becoming" Completed and stamps it with TODAY, which would
-- make every task you finished earlier claim it was completed at the moment of this migration. The guard lets this
-- file also run on a database that never had the trigger.
do $$
begin
  if exists (select 1 from pg_trigger where tgname = 'tasks_stamp_submitted_at' and tgrelid = 'public.tasks'::regclass) then
    alter table public.tasks disable trigger tasks_stamp_submitted_at;
  end if;
end $$;

-- 3. Rewrite the stored words.
update public.tasks       set status       = case status
                                               when 'todo'    then 'pending'
                                               when 'waiting' then 'uat'
                                               when 'done'    then 'completed'
                                               else status
                                             end;
update public.eod_updates set status_after = case status_after
                                               when 'todo'    then 'pending'
                                               when 'waiting' then 'uat'
                                               when 'done'    then 'completed'
                                               else status_after
                                             end;

-- 4. Put the rules back with the new words, and restore the default.
alter table public.tasks
  add constraint tasks_status_check check (status in ('pending', 'progress', 'uat', 'completed'));
alter table public.tasks
  add constraint tasks_done_has_completed_on check ((status = 'completed') = (completed_on is not null));
alter table public.eod_updates
  add constraint eod_updates_status_after_check check (status_after in ('pending', 'progress', 'uat', 'completed'));
alter table public.tasks alter column status set default 'pending';

-- Put the timestamp trigger back on (same guard as above).
do $$
begin
  if exists (select 1 from pg_trigger where tgname = 'tasks_stamp_submitted_at' and tgrelid = 'public.tasks'::regclass) then
    alter table public.tasks enable trigger tasks_stamp_submitted_at;
  end if;
end $$;

commit;

-- Check afterwards: every row should show one of the four new words and nothing else.
-- select status, count(*) from public.tasks group by status order by status;
-- select status_after, count(*) from public.eod_updates group by status_after order by status_after;
