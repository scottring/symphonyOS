-- Helpers (2026-12-19): Symphony suggests things on a trip; suggestions wait in
-- a holding table until the person keeps one. Nothing in Today, Week, the wall
-- or any count reads these tables.
--
-- plan_suggestions: one row per idea / needs-you / checklist / note, per trip
--   (task_id) and scope. plan_runs: one row per look, so a run never fails silently.
-- Privacy follows tasks: own rows, or shared rows (couple/compound) from the
--   household (my_household_user_ids, 20261013170000). Private = 'individual'.
-- Allowance: 'plan-helper' joins ai_guarded_routes() as an interactive route
--   (must match GUARDED_AI_ROUTES in supabase/functions/_shared/aiUsage.ts).
-- Rollback: rollback/20261219120000_plan_suggestions.down.sql.

create table if not exists public.plan_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  task_id uuid not null references public.tasks(id) on delete cascade,
  scope text not null default 'individual' check (scope in ('individual', 'couple', 'compound')),
  part text not null check (part in ('there', 'stay', 'eat', 'todo', 'people', 'before', 'away', 'packing')),
  kind text not null check (kind in ('needs_you', 'idea', 'checklist', 'note')),
  key text not null,
  payload jsonb not null,
  status text not null default 'open' check (status in ('open', 'kept', 'dropped', 'done')),
  reason text,
  kept_ref uuid,
  run_id uuid not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (task_id, scope, key)
);
create index if not exists plan_suggestions_task_idx on public.plan_suggestions (task_id);

create table if not exists public.plan_runs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  scope text not null,
  status text not null check (status in ('running', 'ok', 'limited', 'failed')),
  error text,
  started_at timestamptz default now(),
  finished_at timestamptz
);
create index if not exists plan_runs_task_started_idx on public.plan_runs (task_id, started_at desc);

alter table public.plan_suggestions enable row level security;
alter table public.plan_runs enable row level security;

do $$
declare t text;
begin
  foreach t in array array['plan_suggestions', 'plan_runs'] loop
    execute format('drop policy if exists "Users can view %1$s" on public.%1$I', t);
    execute format('drop policy if exists "Users can insert %1$s" on public.%1$I', t);
    execute format('drop policy if exists "Users can update %1$s" on public.%1$I', t);
    execute format('drop policy if exists "Users can delete %1$s" on public.%1$I', t);
    execute format($p$create policy "Users can view %1$s" on public.%1$I for select to authenticated
      using (((select auth.uid()) = user_id) or (scope = any (array['couple'::text, 'compound'::text]) and user_id in (select public.my_household_user_ids())))$p$, t);
    execute format($p$create policy "Users can insert %1$s" on public.%1$I for insert to authenticated
      with check ((select auth.uid()) = user_id)$p$, t);
    execute format($p$create policy "Users can update %1$s" on public.%1$I for update to authenticated
      using (((select auth.uid()) = user_id) or (scope = any (array['couple'::text, 'compound'::text]) and user_id in (select public.my_household_user_ids())))
      with check (((select auth.uid()) = user_id) or (scope = any (array['couple'::text, 'compound'::text]) and user_id in (select public.my_household_user_ids())))$p$, t);
    execute format($p$create policy "Users can delete %1$s" on public.%1$I for delete to authenticated
      using ((select auth.uid()) = user_id)$p$, t);
  end loop;
end $$;

-- updated_at is stamped by the database (20261015200000).
drop trigger if exists touch_updated_at on public.plan_suggestions;
create trigger touch_updated_at before update on public.plan_suggestions
  for each row execute function public.touch_updated_at();

-- The allowance: 'plan-helper' is an interactive route.
create or replace function public.ai_guarded_routes()
returns text[] language sql immutable as $$
  select array[
    'symphony-agent', 'workspace-voice', 'wall-ask', 'wall-say',
    'analyze-attachment', 'analyze-capture', 'analyze-link', 'extract-capture', 'parse-page', 'plan-from-paper', 'routine-from-doc',
    'goal-planning-chat', 'planning-conversation', 'tend-week', 'sharpen-goal', 'suggest-waiting-for', 'rhythms-parse',
    'kiosk-agent', 'math-story', 'meal-planner-chat', 'meal-slot-suggest', 'semantic-search', 'note-match',
    'question-ideas', 'walk-suggest', 'plan-helper'
  ]
$$;

notify pgrst, 'reload schema';
