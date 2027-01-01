-- Deals with a kid, and a grown-up's line on how a day went (Scott, 2027-01-01).
--
-- A deal is one agreement for one situation ("up until midnight, then I stay
-- in bed"): what the kid does, what is always OK, and what it is worth. The
-- kid agrees on their own tablet; a grown-up says how it went.
--
-- Who sees a deal: the household's grown-ups, and that kid's own tablet. The
-- kitchen wall and another kid's tablet see nothing. Only grown-ups write; a
-- tablet can only agree, through agree_kid_deal. Notes are for grown-ups
-- alone: no display reads them, the kid's own tablet included.

create table if not exists public.kid_deals (
  id uuid primary key default gen_random_uuid(),
  -- The household's data owner, as on family_members (its user_id).
  user_id uuid not null references auth.users(id) on delete cascade,
  family_member_id uuid not null references public.family_members(id) on delete cascade,
  day date not null,
  title text not null check (length(title) between 1 and 80),
  promises text[] not null check (cardinality(promises) between 1 and 5 and pg_column_size(promises) < 4096),
  -- What is always OK, such as coming to get a grown-up.
  always_ok text not null default '' check (length(always_ok) <= 240),
  -- Doing it with help earns half.
  worth smallint not null default 20 check (worth in (20, 40, 60)),
  earns_for date not null check (earns_for = day or earns_for = day + 1),
  agreed_at timestamptz,
  outcome text check (outcome in ('did', 'help', 'not')),
  closed_at timestamptz,
  -- When the deal itself last changed: an agreement is to these words.
  words_at timestamptz not null default now()
);
create index if not exists kid_deals_member_day_idx on public.kid_deals(family_member_id, day);
create index if not exists kid_deals_user_idx on public.kid_deals(user_id);

create table if not exists public.kid_day_notes (
  user_id uuid not null references auth.users(id) on delete cascade,
  family_member_id uuid not null references public.family_members(id) on delete cascade,
  day date not null,
  note text not null check (length(note) between 1 and 500),
  updated_at timestamptz not null default now(),
  primary key (family_member_id, day)
);
create index if not exists kid_day_notes_user_idx on public.kid_day_notes(user_id);

-- A changed deal has to be agreed again.
create or replace function public.kid_deals_changed() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if (new.day, new.title, new.promises, new.always_ok, new.worth, new.earns_for)
     is distinct from (old.day, old.title, old.promises, old.always_ok, old.worth, old.earns_for) then
    new.agreed_at := null;
    new.words_at := clock_timestamp();
  end if;
  return new;
end $$;
drop trigger if exists kid_deals_changed on public.kid_deals;
create trigger kid_deals_changed before update on public.kid_deals for each row execute function public.kid_deals_changed();

alter table public.kid_deals enable row level security;
alter table public.kid_day_notes enable row level security;
revoke all on public.kid_deals, public.kid_day_notes from anon, authenticated;
grant select, insert, update, delete on public.kid_deals, public.kid_day_notes to authenticated;

drop policy if exists "grown-ups and the kid's own tablet read" on public.kid_deals;
create policy "grown-ups and the kid's own tablet read" on public.kid_deals for select to authenticated using (
  family_member_id = (select public.my_display_member())
  or (not (select public.is_display()) and user_id in (select public.my_household_user_ids())));
drop policy if exists "grown-ups read" on public.kid_day_notes;
create policy "grown-ups read" on public.kid_day_notes for select to authenticated using (
  not (select public.is_display()) and user_id in (select public.my_household_user_ids()));

-- user_id must be the kid's own data owner, as on kid_days.
do $$
declare t text;
begin
  foreach t in array array['kid_deals', 'kid_day_notes'] loop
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

-- Agree to a deal: the kid on their own tablet, or a grown-up for them. Only
-- to the words that were on screen (p_words_at), and only while it is open.
-- True when the deal is agreed.
create or replace function public.agree_kid_deal(p_id uuid, p_words_at timestamptz)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare d record;
begin
  select * into d from public.kid_deals where id = p_id for update;
  if not found or auth.uid() is null
     or (public.is_display() and d.family_member_id is distinct from public.my_display_member())
     or (not public.is_display() and d.user_id not in (select public.my_household_user_ids())) then
    raise exception 'No such deal' using errcode = '42501';
  end if;
  if d.agreed_at is not null then return true; end if;
  if d.outcome is not null or d.words_at is distinct from p_words_at then return false; end if;
  update public.kid_deals set agreed_at = now() where id = p_id;
  return true;
end $$;
revoke all on function public.agree_kid_deal(uuid, timestamptz) from public, anon;
grant execute on function public.agree_kid_deal(uuid, timestamptz) to authenticated;
