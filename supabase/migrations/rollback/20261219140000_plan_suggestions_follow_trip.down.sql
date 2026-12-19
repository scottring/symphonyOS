-- Rollback of 20261219140000_plan_suggestions_follow_trip: the policies as
-- 20261219120000 made them (no check on the trip).
do $$
declare t text;
begin
  foreach t in array array['plan_suggestions', 'plan_runs'] loop
    execute format('drop policy if exists "Users can view %1$s" on public.%1$I', t);
    execute format('drop policy if exists "Users can insert %1$s" on public.%1$I', t);
    execute format('drop policy if exists "Users can update %1$s" on public.%1$I', t);
    execute format($p$create policy "Users can view %1$s" on public.%1$I for select to authenticated
      using (((select auth.uid()) = user_id) or (scope = any (array['couple'::text, 'compound'::text]) and user_id in (select public.my_household_user_ids())))$p$, t);
    execute format($p$create policy "Users can insert %1$s" on public.%1$I for insert to authenticated
      with check ((select auth.uid()) = user_id)$p$, t);
    execute format($p$create policy "Users can update %1$s" on public.%1$I for update to authenticated
      using (((select auth.uid()) = user_id) or (scope = any (array['couple'::text, 'compound'::text]) and user_id in (select public.my_household_user_ids())))
      with check (((select auth.uid()) = user_id) or (scope = any (array['couple'::text, 'compound'::text]) and user_id in (select public.my_household_user_ids())))$p$, t);
  end loop;
end $$;

notify pgrst, 'reload schema';
