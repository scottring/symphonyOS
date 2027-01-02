-- What a person hid from their own day page (Scott, 2027-01-02: "make
-- individual items easy to hide from the timeline"). Only what one person
-- sees: nothing is deleted, moved or changed for anyone else. A routine is
-- hidden every time (day is null), anything else on that one day.

create table if not exists public.timeline_hidden (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item text not null check (length(item) between 1 and 400),
  day date,
  created_at timestamptz not null default now(),
  unique nulls not distinct (user_id, item, day)
);

alter table public.timeline_hidden enable row level security;
revoke all on public.timeline_hidden from anon, authenticated;
grant select, insert, delete on public.timeline_hidden to authenticated;

drop policy if exists "own rows only: read" on public.timeline_hidden;
create policy "own rows only: read" on public.timeline_hidden for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "own rows only: add" on public.timeline_hidden;
create policy "own rows only: add" on public.timeline_hidden for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "own rows only: remove" on public.timeline_hidden;
create policy "own rows only: remove" on public.timeline_hidden for delete to authenticated using (user_id = (select auth.uid()));
