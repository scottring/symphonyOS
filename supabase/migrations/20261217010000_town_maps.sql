-- What a person, or a family together, changed on their map: the names of its buildings and rooms,
-- and which are on. One row per household (everyone in it reads and edits it) and one per person
-- (theirs alone, laid over the family's). No row means the town as it comes. The rooms themselves
-- are in the apps; `choices` holds only the differences:
--   {"buildings": {"school": {"name": "Studio", "off": false, "offWall": true}}, "rooms": {"soff": {"off": true}}}
-- Nothing here decides who sees a task: tasks keep their own row rules.
create table if not exists public.town_maps (
  id uuid primary key default gen_random_uuid(),
  household_id uuid unique references public.households (id) on delete cascade,
  user_id uuid unique references auth.users (id) on delete cascade,
  choices jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint town_maps_one_owner check (num_nonnulls(household_id, user_id) = 1),
  constraint town_maps_shape check (jsonb_typeof(choices) = 'object' and octet_length(choices::text) <= 16384)
);

alter table public.town_maps enable row level security;
revoke all on public.town_maps from anon, authenticated;
grant select, insert, update on public.town_maps to authenticated;
grant all on public.town_maps to service_role;

drop policy if exists town_maps_read on public.town_maps;
create policy town_maps_read on public.town_maps for select to authenticated
  using (user_id = (select auth.uid()) or household_id in (select public.get_user_household_ids((select auth.uid()))));
drop policy if exists town_maps_add on public.town_maps;
create policy town_maps_add on public.town_maps for insert to authenticated
  with check (user_id = (select auth.uid()) or household_id in (select public.get_user_household_ids((select auth.uid()))));
drop policy if exists town_maps_change on public.town_maps;
create policy town_maps_change on public.town_maps for update to authenticated
  using (user_id = (select auth.uid()) or household_id in (select public.get_user_household_ids((select auth.uid()))))
  with check (user_id = (select auth.uid()) or household_id in (select public.get_user_household_ids((select auth.uid()))));

-- A wall or a child's tablet reads the family's names and changes nothing.
drop trigger if exists refuse_display_write on public.town_maps;
create trigger refuse_display_write before insert or update or delete on public.town_maps
  for each row execute function public.refuse_display_write();

-- A row keeps its owner, and says when it last changed.
create or replace function public.town_maps_touch() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.household_id is distinct from old.household_id or new.user_id is distinct from old.user_id then
    raise exception 'A map keeps its owner' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists town_maps_touch on public.town_maps;
create trigger town_maps_touch before update on public.town_maps for each row execute function public.town_maps_touch();

notify pgrst, 'reload schema';
