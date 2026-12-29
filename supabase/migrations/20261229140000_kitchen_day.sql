-- A single approved day per explicitly paired wall login. No access to
-- tasks/calendars and no blanket household or anonymous read permission.
create schema if not exists private;
create table private.kitchen_days (
  viewer uuid primary key references auth.users(id) on delete cascade,
  writer_hash bytea not null unique check (octet_length(writer_hash) = 32),
  day date, revision bigint not null default 0, items jsonb not null default '[]'
);
alter table private.kitchen_days enable row level security;
revoke all on private.kitchen_days from public, anon, authenticated;

-- Both RPCs run as the migration owner. Callers cannot use this helper to
-- look up other devices. Keep normal Settings revocation effective here too.
create function private.is_active_kitchen_display(viewer uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1
      from public.household_displays d
      join public.household_members m
        on m.user_id = d.user_id and m.household_id = d.household_id
     where d.user_id = $1 and d.revoked_at is null
       and d.family_member_id is null and d.layout is null
       and m.role = 'display' and m.status = 'active'
  );
$$;
revoke all on function private.is_active_kitchen_display(uuid) from public, anon, authenticated;

create function public.read_kitchen_day(viewer uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('date', k.day, 'revision', k.revision, 'items', k.items)
    from private.kitchen_days k
   where k.viewer = auth.uid() and k.viewer = $1
     and private.is_active_kitchen_display(k.viewer)
     and k.day = (now() at time zone 'America/New_York')::date;
$$;
revoke all on function public.read_kitchen_day(uuid) from public, anon, authenticated;
grant execute on function public.read_kitchen_day(uuid) to authenticated;

-- The planner holds a dedicated random 256-bit write key. It cannot read
-- anything or choose the receiving account. Supabase forwards headers via
-- request.headers. The key is never sent to the household browser.
create function public.publish_kitchen_day(board jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  secret text := current_setting('request.headers', true)::jsonb->>'x-kitchen-key';
  wall private.kitchen_days%rowtype;
  today date := (now() at time zone 'America/New_York')::date;
  rev bigint; item jsonb; start_min int; finish int; last_start int := 0; last_end int := 0;
begin
  if secret is null or secret !~ '^[0-9a-f]{64}$' then return false; end if;
  select * into wall from private.kitchen_days
    where writer_hash = sha256(convert_to(secret, 'UTF8'))
      and private.is_active_kitchen_display(viewer)
    for update;
  if not found then return false; end if;
  if board is null or jsonb_typeof(board) <> 'object' or pg_column_size(board) > 65536
    or board - array['date','revision','items'] <> '{}'
    or board->>'date' is distinct from today::text
    or jsonb_typeof(board->'revision') is distinct from 'number'
    or board->>'revision' !~ '^[1-9][0-9]{0,14}$'
    or jsonb_typeof(board->'items') is distinct from 'array'
    or jsonb_array_length(board->'items') > 64 then return false; end if;
  rev := (board->>'revision')::bigint;
  if rev <= wall.revision then
    return rev = wall.revision and wall.day = today and wall.items = board->'items';
  end if;
  for item in select value from jsonb_array_elements(board->'items') loop
    if jsonb_typeof(item) <> 'object' or item - array['time','len','name','calendar','parallel'] <> '{}'
      or jsonb_typeof(item->'time') is distinct from 'number' or item->>'time' !~ '^[0-9]{1,4}$'
      or jsonb_typeof(item->'len') is distinct from 'number' or item->>'len' !~ '^[1-9][0-9]{0,3}$'
      or jsonb_typeof(item->'name') is distinct from 'string'
      or length(item->>'name') > 105 or item->>'name' !~ '[^[:space:]]'
      or (item ? 'calendar' and item->'calendar' <> 'true')
      or (item ? 'parallel' and (item->'parallel' <> 'true' or not item ? 'calendar'))
      then return false; end if;
    start_min := (item->>'time')::int;
    finish := start_min + (item->>'len')::int;
    if finish > 1440 or start_min < last_start then return false; end if;
    last_start := start_min;
    if not item ? 'parallel' then
      if start_min < last_end then return false; end if;
      last_end := finish;
    end if;
  end loop;
  update private.kitchen_days set day = today, revision = rev, items = board->'items'
    where viewer = wall.viewer;
  return true;
end;
$$;
revoke all on function public.publish_kitchen_day(jsonb) from public, authenticated, anon;
grant execute on function public.publish_kitchen_day(jsonb) to anon;
