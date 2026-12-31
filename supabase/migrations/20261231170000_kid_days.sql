-- A kid's day, hour by hour (Scott, 2026-12-31).
--
-- On long days and after an outing, a grown-up starts a day for a kid: what
-- happens when, and what comes tomorrow. The kid's tablet shows what is now
-- and what is next. A grown-up marks each hour 0, 10 or 20 minutes of screen
-- time, for the same day or for the next one.
--
-- Who sees it: the household's grown-ups, and that kid's own tablet. The
-- kitchen wall and another kid's tablet see nothing. Only grown-ups write.

create table if not exists public.kid_days (
  -- The household's data owner, as on family_members (its user_id).
  user_id uuid not null references auth.users(id) on delete cascade,
  family_member_id uuid not null references public.family_members(id) on delete cascade,
  day date not null,
  -- [{ id, start: 'HH:MM', what, goal, earns }], in time order.
  blocks jsonb not null default '[]' check (jsonb_typeof(blocks) = 'array' and jsonb_array_length(blocks) <= 24 and pg_column_size(blocks) < 16384),
  -- The day the minutes are for: this one or the next.
  earns_for date not null,
  tomorrow text not null default '' check (length(tomorrow) <= 200),
  updated_at timestamptz not null default now(),
  primary key (family_member_id, day),
  check (earns_for = day or earns_for = day + 1)
);

-- One row per hour marked, apart from the plan, so changing the plan on one
-- phone never undoes an hour marked on another.
create table if not exists public.kid_day_marks (
  user_id uuid not null references auth.users(id) on delete cascade,
  family_member_id uuid not null,
  day date not null,
  block_id text not null check (length(block_id) between 1 and 40),
  minutes smallint not null check (minutes in (0, 10, 20)),
  marked_at timestamptz not null default now(),
  primary key (family_member_id, day, block_id),
  foreign key (family_member_id, day) references public.kid_days(family_member_id, day) on delete cascade
);
create index if not exists kid_days_user_idx on public.kid_days(user_id);
create index if not exists kid_day_marks_user_idx on public.kid_day_marks(user_id);

alter table public.kid_days enable row level security;
alter table public.kid_day_marks enable row level security;
revoke all on public.kid_days, public.kid_day_marks from anon, authenticated;
grant select, insert, update, delete on public.kid_days, public.kid_day_marks to authenticated;

-- user_id must be the kid's own data owner, so a row can't be filed under one
-- household and point at another's kid.
do $$
declare t text;
begin
  foreach t in array array['kid_days', 'kid_day_marks'] loop
    execute format('drop policy if exists "grown-ups and the kid''s own tablet read" on public.%I', t);
    execute format($p$create policy "grown-ups and the kid's own tablet read" on public.%I
      for select to authenticated using (
        family_member_id = (select public.my_display_member())
        or (not (select public.is_display()) and user_id in (select public.my_household_user_ids())))$p$, t);
    execute format('drop policy if exists "grown-ups add" on public.%I', t);
    execute format($p$create policy "grown-ups add" on public.%I
      for insert to authenticated with check (
        not (select public.is_display()) and user_id in (select public.my_household_user_ids())
        and exists (select 1 from public.family_members fm where fm.id = family_member_id and fm.user_id = %I.user_id))$p$, t, t);
    execute format('drop policy if exists "grown-ups change" on public.%I', t);
    execute format($p$create policy "grown-ups change" on public.%I
      for update to authenticated using (
        not (select public.is_display()) and user_id in (select public.my_household_user_ids()))
      with check (
        not (select public.is_display()) and user_id in (select public.my_household_user_ids())
        and exists (select 1 from public.family_members fm where fm.id = family_member_id and fm.user_id = %I.user_id))$p$, t, t);
    execute format('drop policy if exists "grown-ups remove" on public.%I', t);
    execute format($p$create policy "grown-ups remove" on public.%I
      for delete to authenticated using (
        not (select public.is_display()) and user_id in (select public.my_household_user_ids()))$p$, t);
  end loop;
end $$;
