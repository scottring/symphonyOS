-- Kids' room lights on their tablets (Scott, 2026-12-10).
--
-- Home Assistant runs on the kitchen wall Pi and only the wall's own browser
-- reaches it (loopback; see src/lib/wall/lights). A kid's tablet never talks
-- to Home Assistant and holds no Home Assistant token. Instead:
--
--   * The wall reports the lights it sees (home_lights): name, on/off,
--     brightness, colour support. Each kid's tablet can read only the lights
--     a grown-up gave that tablet in Settings → Displays.
--   * A kid's tablet asks for a change (request_light_change) for one of its
--     own lights, with a brightness from 1 to 100 and a colour from a fixed
--     list. Nothing else can be asked for.
--   * The wall takes the asks (take_light_commands), checks them again and
--     carries them out through Home Assistant. An ask older than a minute is
--     dropped, so a light never changes long after the tap.
--
-- A grown-up (owner, admin or member) may read and change every light the
-- wall reports; a kitchen wall may too. Every write goes through the
-- functions below: the tables grant no direct insert, update or delete.

alter table public.household_displays
  add column if not exists light_entity_ids text[] not null default '{}';

create table if not exists public.home_lights (
  household_id uuid not null references public.households(id) on delete cascade,
  entity_id text not null check (entity_id ~ '^light\.[a-z0-9_]+$'),
  name text not null,
  is_on boolean not null default false,
  unavailable boolean not null default false,
  brightness int check (brightness between 1 and 100),
  -- The colour now, as Home Assistant reports it, for the tablet's swatch.
  rgb int[] check (rgb is null or (array_length(rgb, 1) = 3)),
  dims boolean not null default false,
  colors boolean not null default false,
  whites boolean not null default false,
  reported_at timestamptz not null default now(),
  primary key (household_id, entity_id)
);
alter table public.home_lights enable row level security;
grant select on public.home_lights to authenticated;

create table if not exists public.home_light_commands (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  entity_id text not null,
  requested_by uuid not null references auth.users(id) on delete cascade,
  is_on boolean not null,
  brightness int check (brightness between 1 and 100),
  color text check (color in ('warm', 'daylight', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink')),
  created_at timestamptz not null default now(),
  taken_at timestamptz
);
create index if not exists home_light_commands_pending_idx on public.home_light_commands(household_id, created_at) where taken_at is null;
alter table public.home_light_commands enable row level security;
grant select on public.home_light_commands to authenticated;

-- The caller's household and what it may do with the lights:
--   'all'  a grown-up or a kitchen wall: every light the wall reports
--   'kid'  a kid's tablet: only its own lights
--   null   nothing (not in a household, or a revoked display)
create or replace function public.my_light_reach()
returns table (household_id uuid, reach text, entity_ids text[])
language sql stable security definer set search_path = public, pg_temp as $$
  select hm.household_id,
         case when hm.role in ('owner', 'admin', 'member') then 'all'
              when d.family_member_id is null then 'all'
              else 'kid' end,
         coalesce(d.light_entity_ids, '{}')
  from public.household_members hm
  left join public.household_displays d on d.user_id = hm.user_id and d.household_id = hm.household_id and d.revoked_at is null
  where hm.user_id = auth.uid() and hm.status = 'active'
    and (hm.role in ('owner', 'admin', 'member') or (hm.role = 'display' and d.id is not null))
  limit 1
$$;
revoke all on function public.my_light_reach() from public, anon;
grant execute on function public.my_light_reach() to authenticated;

drop policy if exists "see the lights you may use" on public.home_lights;
create policy "see the lights you may use" on public.home_lights
  for select using (
    exists (select 1 from public.my_light_reach() r
            where r.household_id = home_lights.household_id
              and (r.reach = 'all' or home_lights.entity_id = any(r.entity_ids)))
  );

-- Only the wall (and grown-ups) see the asks; the wall listens for new ones.
drop policy if exists "the wall sees the asks" on public.home_light_commands;
create policy "the wall sees the asks" on public.home_light_commands
  for select using (
    exists (select 1 from public.my_light_reach() r
            where r.household_id = home_light_commands.household_id and r.reach = 'all')
  );

-- The kitchen wall: what Home Assistant says now. Lights it no longer
-- reports are removed. At most 200.
create or replace function public.report_home_lights(p_lights jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; l jsonb; ids text[] := '{}';
begin
  select * into r from public.my_light_reach();
  if r is null or r.reach <> 'all' then raise exception 'Only the kitchen wall reports the lights' using errcode = '42501'; end if;
  if jsonb_typeof(p_lights) <> 'array' or jsonb_array_length(p_lights) > 200 then raise exception 'A list of up to 200 lights'; end if;
  for l in select * from jsonb_array_elements(p_lights) loop
    insert into public.home_lights as h (household_id, entity_id, name, is_on, unavailable, brightness, rgb, dims, colors, whites, reported_at)
    values (r.household_id, l->>'id', left(coalesce(nullif(trim(l->>'name'), ''), l->>'id'), 80),
            coalesce((l->>'on')::boolean, false), coalesce((l->>'unavailable')::boolean, false),
            (l->>'brightness')::int,
            case when jsonb_typeof(l->'rgb') = 'array' then array(select (x)::int from jsonb_array_elements_text(l->'rgb') x) end,
            coalesce((l->>'dims')::boolean, false), coalesce((l->>'colors')::boolean, false), coalesce((l->>'whites')::boolean, false), now())
    on conflict (household_id, entity_id) do update set
      name = excluded.name, is_on = excluded.is_on, unavailable = excluded.unavailable, brightness = excluded.brightness,
      rgb = excluded.rgb, dims = excluded.dims, colors = excluded.colors, whites = excluded.whites, reported_at = now();
    ids := ids || (l->>'id');
  end loop;
  delete from public.home_lights where household_id = r.household_id and not (entity_id = any(ids));
end $$;
revoke all on function public.report_home_lights(jsonb) from public, anon;
grant execute on function public.report_home_lights(jsonb) to authenticated;

-- A tablet (or a grown-up) asks for one light to change. A kid's tablet may
-- ask only for its own lights, and at most 30 times a minute.
create or replace function public.request_light_change(p_entity_id text, p_on boolean, p_brightness int default null, p_color text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; me uuid := auth.uid();
begin
  select * into r from public.my_light_reach();
  if r is null then raise exception 'Not in a household' using errcode = '42501'; end if;
  if r.reach = 'kid' and not (p_entity_id = any(r.entity_ids)) then
    raise exception 'This tablet can only change its own lights' using errcode = '42501';
  end if;
  if not exists (select 1 from public.home_lights where household_id = r.household_id and entity_id = p_entity_id) then
    raise exception 'No such light';
  end if;
  if p_brightness is not null and (p_brightness < 1 or p_brightness > 100) then raise exception 'Brightness is 1 to 100'; end if;
  if p_color is not null and p_color not in ('warm', 'daylight', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink') then
    raise exception 'Not one of the colours';
  end if;
  if (select count(*) from public.home_light_commands where requested_by = me and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'Too many taps; wait a moment';
  end if;
  insert into public.home_light_commands (household_id, entity_id, requested_by, is_on, brightness, color)
  values (r.household_id, p_entity_id, me, p_on, case when p_on then p_brightness end, case when p_on then p_color end);
  -- Done asks older than a day are not kept.
  delete from public.home_light_commands where household_id = r.household_id and created_at < now() - interval '1 day';
  return jsonb_build_object('asked', true);
end $$;
revoke all on function public.request_light_change(text, boolean, int, text) from public, anon;
grant execute on function public.request_light_change(text, boolean, int, text) to authenticated;

-- The kitchen wall takes the asks of the last minute, oldest first, and
-- marks them taken. Each is checked again: the tablet that asked must still
-- be paired and still have that light.
create or replace function public.take_light_commands()
returns table (id uuid, entity_id text, is_on boolean, brightness int, color text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  select * into r from public.my_light_reach();
  if r is null or r.reach <> 'all' then raise exception 'Only the kitchen wall carries out the asks' using errcode = '42501'; end if;
  return query
  with mine as (
    select c.id from public.home_light_commands c
    where c.household_id = r.household_id and c.taken_at is null
    for update skip locked
  ), taken as (
    update public.home_light_commands c set taken_at = now()
    from mine where c.id = mine.id
    returning c.id, c.entity_id, c.is_on, c.brightness, c.color, c.created_at, c.requested_by
  )
  select t.id, t.entity_id, t.is_on, t.brightness, t.color
  from taken t
  where t.created_at > now() - interval '1 minute'
    and exists (
      select 1 from public.household_members hm
      left join public.household_displays d on d.user_id = hm.user_id and d.household_id = hm.household_id and d.revoked_at is null
      where hm.user_id = t.requested_by and hm.household_id = r.household_id and hm.status = 'active'
        and (hm.role in ('owner', 'admin', 'member')
             or (hm.role = 'display' and d.id is not null and (d.family_member_id is null or t.entity_id = any(d.light_entity_ids))))
    )
  order by t.created_at;
end $$;
revoke all on function public.take_light_commands() from public, anon;
grant execute on function public.take_light_commands() to authenticated;

-- Owner or admin: which lights a kid's tablet may change.
create or replace function public.set_display_lights(p_display_id uuid, p_entity_ids text[])
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); d record;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  select * into d from public.household_displays where id = p_display_id and revoked_at is null;
  if d is null then raise exception 'No such display'; end if;
  if not exists (select 1 from public.household_members
                 where user_id = me and household_id = d.household_id and status = 'active' and role in ('owner', 'admin')) then
    raise exception 'Only a household owner or admin can choose a tablet''s lights';
  end if;
  if d.family_member_id is null then raise exception 'Only a kid''s tablet gets its own lights'; end if;
  if exists (select 1 from unnest(coalesce(p_entity_ids, '{}')) e where e !~ '^light\.[a-z0-9_]+$') then
    raise exception 'Not a light';
  end if;
  update public.household_displays set light_entity_ids = coalesce(p_entity_ids, '{}') where id = d.id;
  return jsonb_build_object('lights', coalesce(p_entity_ids, '{}'));
end $$;
revoke all on function public.set_display_lights(uuid, text[]) from public, anon;
grant execute on function public.set_display_lights(uuid, text[]) to authenticated;

-- my_display says which lights the tablet has.
create or replace function public.my_display()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', d.id, 'name', d.name, 'household_id', d.household_id, 'family_member_id', d.family_member_id,
                            'layout', d.layout, 'light_entity_ids', d.light_entity_ids)
  from public.household_displays d
  where d.user_id = auth.uid() and d.revoked_at is null and public.is_display()
  limit 1
$$;
revoke all on function public.my_display() from public, anon;
grant execute on function public.my_display() to authenticated;

-- The wall hears a new ask at once (Realtime, under the policy above).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'home_light_commands') then
    alter publication supabase_realtime add table public.home_light_commands;
  end if;
end $$;

notify pgrst, 'reload schema';
