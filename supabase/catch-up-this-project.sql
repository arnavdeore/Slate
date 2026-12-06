-- Slate: bring the project the app actually reads (pbbdwskqivpjwqkwxdsi) up to date. Every statement is safe to run twice.
-- ORDER MATTERS: the status rename goes first, so the timestamp trigger created later never stamps old finished tasks.
-- Ends with a SELECT that proves what exists, so a silent no-op cannot hide.

-- 1. status rename
begin;
alter table public.tasks        drop constraint if exists tasks_status_check;
alter table public.tasks        drop constraint if exists tasks_done_has_completed_on;
alter table public.eod_updates  drop constraint if exists eod_updates_status_after_check;
alter table public.tasks alter column status drop default;
do $$
begin
  if exists (select 1 from pg_trigger where tgname = 'tasks_stamp_submitted_at' and tgrelid = 'public.tasks'::regclass) then
    alter table public.tasks disable trigger tasks_stamp_submitted_at;
  end if;
end $$;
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
alter table public.tasks
  add constraint tasks_status_check check (status in ('pending', 'progress', 'uat', 'completed'));
alter table public.tasks
  add constraint tasks_done_has_completed_on check ((status = 'completed') = (completed_on is not null));
alter table public.eod_updates
  add constraint eod_updates_status_after_check check (status_after in ('pending', 'progress', 'uat', 'completed'));
alter table public.tasks alter column status set default 'pending';
do $$
begin
  if exists (select 1 from pg_trigger where tgname = 'tasks_stamp_submitted_at' and tgrelid = 'public.tasks'::regclass) then
    alter table public.tasks enable trigger tasks_stamp_submitted_at;
  end if;
end $$;
commit;

-- 2. repeating tasks
alter table public.tasks add column if not exists repeat_rule text;
alter table public.tasks add column if not exists repeat_days smallint[];
alter table public.tasks drop constraint if exists tasks_repeat_rule_valid;
alter table public.tasks add constraint tasks_repeat_rule_valid
  check (repeat_rule is null or repeat_rule in ('daily', 'workday', 'weekly', 'fortnightly', 'monthly', 'custom'));
alter table public.tasks drop constraint if exists tasks_repeat_days_match;
alter table public.tasks add constraint tasks_repeat_days_match
  check (
    case
      when repeat_rule = 'custom' then
        repeat_days is not null
        and array_length(repeat_days, 1) between 1 and 7
        and repeat_days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
      else repeat_days is null
    end
  );

-- 3. planned start date
alter table public.tasks add column if not exists start_date date;
alter table public.tasks drop constraint if exists tasks_start_before_fixed;
alter table public.tasks add constraint tasks_start_before_fixed
  check (start_date is null or start_date <= fixed_date);

-- 4. actual dates + the marked-completed timestamp
alter table public.tasks add column if not exists started_on   date;
alter table public.tasks add column if not exists finished_on  date;
alter table public.tasks add column if not exists submitted_at timestamptz;
alter table public.tasks drop constraint if exists tasks_started_before_finished;
alter table public.tasks add constraint tasks_started_before_finished
  check (started_on is null or finished_on is null or started_on <= finished_on);
create or replace function public.stamp_submitted_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'completed' then
      new.submitted_at = coalesce(new.submitted_at, now());
    else
      new.submitted_at = null;
    end if;
  elsif new.status = 'completed' and old.status is distinct from 'completed' then
    new.submitted_at = coalesce(new.submitted_at, now());
  elsif new.status <> 'completed' then
    new.submitted_at = null;
  end if;
  return new;
end;
$$;
drop trigger if exists tasks_stamp_submitted_at on public.tasks;
create trigger tasks_stamp_submitted_at
  before insert or update of status on public.tasks
  for each row execute function public.stamp_submitted_at();
revoke execute on function public.stamp_submitted_at() from public, anon, authenticated;

-- 5. delete my account
create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  delete from auth.users where id = caller;
end;
$$;
revoke execute on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;

-- 6. new users get their own name
alter table public.user_settings alter column display_name set default 'User';
alter table public.user_settings alter column job_title set default '';
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_settings (user_id, display_name)
  values (
    new.id,
    left(
      coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
        nullif(initcap(split_part(split_part(coalesce(new.email, ''), '@', 1), '.', 1)), ''),
        'User'
      ),
      60
    )
  );
  return new;
end;
$$;

-- 7. PROOF
select 'status' as what, status as name, count(*)::text as detail from public.tasks group by status
union all
select 'column', column_name, 'present' from information_schema.columns
  where table_schema = 'public' and table_name = 'tasks'
    and column_name in ('start_date', 'started_on', 'finished_on', 'submitted_at', 'repeat_rule', 'repeat_days')
union all
select 'function', proname, 'present' from pg_proc
  where pronamespace = 'public'::regnamespace
    and proname in ('delete_own_account', 'stamp_submitted_at', 'handle_new_user')
union all
select 'trigger', tgname, 'present' from pg_trigger
  where tgrelid = 'public.tasks'::regclass and not tgisinternal
order by 1, 2;
