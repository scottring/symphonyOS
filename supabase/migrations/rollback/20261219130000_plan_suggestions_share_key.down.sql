drop trigger if exists plan_keep_owner on public.plan_suggestions;
drop trigger if exists plan_keep_owner on public.plan_runs;
drop function if exists public.plan_keep_owner();
alter table public.plan_runs drop constraint if exists plan_runs_scope_check;
alter table public.plan_suggestions drop constraint if exists plan_suggestions_task_share_key_key;
alter table public.plan_suggestions drop column if exists share_key;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'plan_suggestions_task_id_scope_key_key' and conrelid = 'public.plan_suggestions'::regclass) then
    alter table public.plan_suggestions add constraint plan_suggestions_task_id_scope_key_key unique (task_id, scope, key);
  end if;
end $$;
notify pgrst, 'reload schema';
