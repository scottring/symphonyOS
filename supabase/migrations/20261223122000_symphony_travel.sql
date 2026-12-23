-- One private plan per signed-in owner. A cleared plan keeps its revision
-- so that an out-of-date device cannot bring a deleted itinerary back.
begin;
create table public.symphony_travel (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  plan jsonb check (plan is null or (
    jsonb_typeof(plan) = 'object' and
    (plan->>'format') is not distinct from 'symphony-trip-1' and
    octet_length(plan::text) <= 600000
  ))
);
alter table public.symphony_travel enable row level security;
revoke all on public.symphony_travel from public, anon, authenticated;
grant select, insert, update(plan, revision) on public.symphony_travel to authenticated;
create policy travel_owner on public.symphony_travel for all to authenticated
  using (user_id = (select auth.uid()) and coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'false')
  with check (user_id = (select auth.uid()) and coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'false');
commit;
