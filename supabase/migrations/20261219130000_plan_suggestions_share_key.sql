-- Helpers (2026-12-19), follow-up to 20261219120000_plan_suggestions.
--
-- 1. Private rows of two members no longer collide. A suggestion's identity was
--    (task_id, scope, key), so Liam's private 'pack:private' and Mia's private
--    'pack:private' on the same trip were the same row: the second person's
--    upsert hit a row RLS hid from them and was refused. Identity is now
--    (task_id, share_key, key): a private row is keyed by its owner, every
--    shared row (couple or compound) by the household.
-- 2. Nobody can take over a row by rewriting its owner. Update RLS lets a
--    household member update a shared row; the check would also pass with
--    user_id set to themselves, which would then let them make it private and
--    hide it from its owner. A trigger refuses any change of user_id.
-- 3. plan_runs.scope gets the same check as plan_suggestions.scope.
-- Idempotent. Both tables were empty when this was written.
-- Rollback: rollback/20261219130000_plan_suggestions_share_key.down.sql.

alter table public.plan_suggestions
  add column if not exists share_key text
  generated always as (case when scope = 'individual' then user_id::text else 'household' end) stored;

alter table public.plan_suggestions drop constraint if exists plan_suggestions_task_id_scope_key_key;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'plan_suggestions_task_share_key_key' and conrelid = 'public.plan_suggestions'::regclass) then
    alter table public.plan_suggestions add constraint plan_suggestions_task_share_key_key unique (task_id, share_key, key);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'plan_runs_scope_check' and conrelid = 'public.plan_runs'::regclass) then
    alter table public.plan_runs add constraint plan_runs_scope_check check (scope in ('individual', 'couple', 'compound'));
  end if;
end $$;

create or replace function public.plan_keep_owner()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'The owner of a % row cannot be changed', tg_table_name using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists plan_keep_owner on public.plan_suggestions;
create trigger plan_keep_owner before update on public.plan_suggestions
  for each row execute function public.plan_keep_owner();
drop trigger if exists plan_keep_owner on public.plan_runs;
create trigger plan_keep_owner before update on public.plan_runs
  for each row execute function public.plan_keep_owner();

notify pgrst, 'reload schema';
