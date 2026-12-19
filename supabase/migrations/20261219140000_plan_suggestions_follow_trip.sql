-- Helpers (2026-12-19), follow-up to 20261219120000 and 20261219130000.
--
-- Suggestions and runs follow their trip. Until now a shared (couple/compound)
-- suggestion was visible to the whole household even when the trip itself was
-- private to its owner, so a suggestion could show a trip the reader can't see.
-- Every policy but delete now also needs the trip to be visible to the caller:
-- the subquery on public.tasks runs under the caller's own tasks RLS.
-- Delete stays own-only, so a person can always clear their own rows.
-- Idempotent: each policy is dropped and made again.
-- Rollback: rollback/20261219140000_plan_suggestions_follow_trip.down.sql.

do $$
declare t text;
begin
  foreach t in array array['plan_suggestions', 'plan_runs'] loop
    execute format('drop policy if exists "Users can view %1$s" on public.%1$I', t);
    execute format('drop policy if exists "Users can insert %1$s" on public.%1$I', t);
    execute format('drop policy if exists "Users can update %1$s" on public.%1$I', t);
    execute format($p$create policy "Users can view %1$s" on public.%1$I for select to authenticated
      using ((((select auth.uid()) = user_id) or (scope = any (array['couple'::text, 'compound'::text]) and user_id in (select public.my_household_user_ids())))
        and exists (select 1 from public.tasks t where t.id = %1$I.task_id))$p$, t);
    execute format($p$create policy "Users can insert %1$s" on public.%1$I for insert to authenticated
      with check (((select auth.uid()) = user_id) and exists (select 1 from public.tasks t where t.id = %1$I.task_id))$p$, t);
    execute format($p$create policy "Users can update %1$s" on public.%1$I for update to authenticated
      using ((((select auth.uid()) = user_id) or (scope = any (array['couple'::text, 'compound'::text]) and user_id in (select public.my_household_user_ids())))
        and exists (select 1 from public.tasks t where t.id = %1$I.task_id))
      with check ((((select auth.uid()) = user_id) or (scope = any (array['couple'::text, 'compound'::text]) and user_id in (select public.my_household_user_ids())))
        and exists (select 1 from public.tasks t where t.id = %1$I.task_id))$p$, t);
  end loop;
end $$;

notify pgrst, 'reload schema';
