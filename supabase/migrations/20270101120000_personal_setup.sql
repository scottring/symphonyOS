-- Symphony made for one person (Scott, 2027-01-01).
--
-- Each grown-up tells Symphony about themselves in their own account: how
-- their week works, what lands on them, what to protect, and whether they
-- want their day prepared. Their answers and their prepared days are theirs
-- alone: no one else in the household can read them, and neither can a wall
-- or a kid's tablet.
--
-- setup_requests is the one shared part: that someone was asked to fill it
-- in, and when they finished. Never what they said.

create table if not exists public.personal_setup (
  user_id uuid primary key references auth.users(id) on delete cascade,
  -- { callMe, work, family, carry, protect, tone }: plain text, read by the assistant.
  about jsonb not null default '{}' check (jsonb_typeof(about) = 'object' and pg_column_size(about) < 16384),
  -- { about | calendar | today | prep: 'done' | 'later' }
  steps jsonb not null default '{}' check (jsonb_typeof(steps) = 'object' and pg_column_size(steps) < 1024),
  -- Whether Today opens on everyone or on what is theirs; null until chosen.
  today_view text check (today_view in ('everyone', 'mine')),
  prep_on boolean not null default false,
  -- A request made before this was answered "not now". Private: nobody is told.
  asks_hidden_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.day_preps (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  body jsonb not null check (jsonb_typeof(body) = 'object' and pg_column_size(body) < 16384),
  prepared_at timestamptz not null default now(),
  primary key (user_id, day)
);

create table if not exists public.setup_requests (
  for_user uuid primary key references auth.users(id) on delete cascade,
  asked_by uuid not null references auth.users(id) on delete cascade,
  asked_at timestamptz not null default now(),
  done_at timestamptz,
  check (for_user <> asked_by)
);
create index if not exists setup_requests_asked_by_idx on public.setup_requests(asked_by);

alter table public.personal_setup enable row level security;
alter table public.day_preps enable row level security;
alter table public.setup_requests enable row level security;
revoke all on public.personal_setup, public.day_preps, public.setup_requests from anon, authenticated;
grant select, insert, update, delete on public.personal_setup, public.day_preps, public.setup_requests to authenticated;

drop policy if exists "only the person" on public.personal_setup;
create policy "only the person" on public.personal_setup for all to authenticated
  using (user_id = (select auth.uid()) and not (select public.is_display()))
  with check (user_id = (select auth.uid()) and not (select public.is_display()));

drop policy if exists "only the person" on public.day_preps;
create policy "only the person" on public.day_preps for all to authenticated
  using (user_id = (select auth.uid()) and not (select public.is_display()))
  with check (user_id = (select auth.uid()) and not (select public.is_display()));

drop policy if exists "the two people read" on public.setup_requests;
create policy "the two people read" on public.setup_requests for select to authenticated
  using ((select auth.uid()) in (for_user, asked_by) and not (select public.is_display()));
drop policy if exists "grown-ups ask" on public.setup_requests;
create policy "grown-ups ask" on public.setup_requests for insert to authenticated
  with check (asked_by = (select auth.uid()) and done_at is null and not (select public.is_display())
    and for_user in (select public.my_household_user_ids()));
-- Asked again by the same person, or finished by the one who was asked.
drop policy if exists "ask again or finish" on public.setup_requests;
create policy "ask again or finish" on public.setup_requests for update to authenticated
  using ((select auth.uid()) in (for_user, asked_by) and not (select public.is_display()))
  with check ((for_user = (select auth.uid()) or (asked_by = (select auth.uid()) and for_user in (select public.my_household_user_ids())))
    and not (select public.is_display()));
drop policy if exists "take it back" on public.setup_requests;
create policy "take it back" on public.setup_requests for delete to authenticated
  using (asked_by = (select auth.uid()) and not (select public.is_display()));
