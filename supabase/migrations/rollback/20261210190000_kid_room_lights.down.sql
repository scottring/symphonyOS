do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'home_light_commands') then
    alter publication supabase_realtime drop table public.home_light_commands;
  end if;
end $$;
drop function if exists public.set_display_lights(uuid, text[]);
drop function if exists public.take_light_commands();
drop function if exists public.request_light_change(text, boolean, int, text);
drop function if exists public.report_home_lights(jsonb);
drop table if exists public.home_light_commands;
drop table if exists public.home_lights;
drop function if exists public.my_light_reach();
create or replace function public.my_display()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', d.id, 'name', d.name, 'household_id', d.household_id, 'family_member_id', d.family_member_id, 'layout', d.layout)
  from public.household_displays d
  where d.user_id = auth.uid() and d.revoked_at is null and public.is_display()
  limit 1
$$;
alter table public.household_displays drop column if exists light_entity_ids;
notify pgrst, 'reload schema';
