-- Dry or wet, night by night (Scott, 2026-12-11).
--
-- Kaleb marks himself dry or wet on his tablet each morning ("Dry or wet?"
-- on his Dry-night checklist). One row per kid per morning: the day he woke
-- up and what he marked. Marking again changes the row; taking the answer
-- back removes it.
--
-- This is health information about a child, so who sees it is narrow:
--   * the household's grown-ups (any signed-in person, not a display), for
--     every kid in the household;
--   * a kid's own tablet, for that kid only.
-- The kitchen wall and another kid's tablet see nothing. Every write goes
-- through set_kid_night: the table grants no direct insert, update or delete.

create table if not exists public.kid_nights (
  -- The household's data owner, as on family_members (its user_id).
  user_id uuid not null references auth.users(id) on delete cascade,
  family_member_id uuid not null references public.family_members(id) on delete cascade,
  -- The morning the night ended: the day he woke up.
  woke_on date not null,
  mark text not null check (mark in ('dry', 'wet')),
  marked_by uuid references auth.users(id) on delete set null,
  marked_at timestamptz not null default now(),
  primary key (family_member_id, woke_on)
);
create index if not exists kid_nights_user_idx on public.kid_nights(user_id);
alter table public.kid_nights enable row level security;
revoke all on public.kid_nights from anon, authenticated;
grant select on public.kid_nights to authenticated;

drop policy if exists "grown-ups and the kid's own tablet see the nights" on public.kid_nights;
create policy "grown-ups and the kid's own tablet see the nights" on public.kid_nights
  for select to authenticated using (
    family_member_id = (select public.my_display_member())
    or (not (select public.is_display()) and user_id in (select public.my_household_user_ids()))
  );

-- Mark a kid's morning dry or wet; a null mark takes it back. A kid's tablet
-- may mark only its own kid; a grown-up any kid in their household. Only a
-- week either side of today.
create or replace function public.set_kid_night(p_member_id uuid, p_woke_on date, p_mark text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare fm record;
begin
  if p_woke_on is null or p_woke_on < current_date - 7 or p_woke_on > current_date + 7 then
    raise exception 'That day is out of reach' using errcode = '22023';
  end if;
  if p_mark is not null and p_mark not in ('dry', 'wet') then
    raise exception 'Dry or wet' using errcode = '22023';
  end if;
  select id, user_id into fm from public.family_members where id = p_member_id;
  if fm is null then raise exception 'No such person' using errcode = '42501'; end if;
  if public.is_display() then
    if public.my_display_member() is distinct from p_member_id then
      raise exception 'This tablet can only mark its own kid' using errcode = '42501';
    end if;
  elsif fm.user_id not in (select public.my_household_user_ids()) then
    raise exception 'No such person' using errcode = '42501';
  end if;

  if p_mark is null then
    delete from public.kid_nights where family_member_id = p_member_id and woke_on = p_woke_on;
  else
    insert into public.kid_nights (user_id, family_member_id, woke_on, mark, marked_by, marked_at)
    values (fm.user_id, p_member_id, p_woke_on, p_mark, auth.uid(), now())
    on conflict (family_member_id, woke_on) do update set
      mark = excluded.mark, marked_by = excluded.marked_by, marked_at = now();
  end if;
  return jsonb_build_object('woke_on', p_woke_on, 'mark', p_mark);
end $$;
revoke all on function public.set_kid_night(uuid, date, text) from public, anon;
grant execute on function public.set_kid_night(uuid, date, text) to authenticated;
