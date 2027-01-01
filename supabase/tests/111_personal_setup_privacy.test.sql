-- Who can read what in 20270101120000_personal_setup.sql. Self-contained: run
-- on an empty scratch database, never a real one:
--   psql -v ON_ERROR_STOP=1 -d scratch -f supabase/tests/111_personal_setup_privacy.test.sql
-- a and b share a home; d is its kitchen display; x lives elsewhere.
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.me', true), '')::uuid $$;
create table public.household_members (user_id uuid, household_id int, role text, status text);
create function public.my_household_user_ids() returns setof uuid language sql stable security definer as $$
  select auth.uid() union select b.user_id from household_members a join household_members b using (household_id)
  where a.user_id = auth.uid() and a.status = 'active' and b.status = 'active' $$;
create function public.is_display() returns boolean language sql stable security definer as $$
  select exists (select 1 from household_members where user_id = auth.uid() and role = 'display') $$;
grant usage on schema auth, public to authenticated;
insert into auth.users select ('00000000-0000-0000-0000-00000000000' || n)::uuid from generate_series(1, 4) n;
insert into household_members values
  ('00000000-0000-0000-0000-000000000001', 1, 'owner', 'active'), ('00000000-0000-0000-0000-000000000002', 1, 'admin', 'active'),
  ('00000000-0000-0000-0000-000000000003', 1, 'display', 'active'), ('00000000-0000-0000-0000-000000000004', 2, 'owner', 'active');
\ir ../migrations/20270101120000_personal_setup.sql
create function pg_temp.ok(t text, v boolean) returns void language plpgsql as $$ begin if v is not true then raise exception 'FAILED: %', t; end if; raise notice 'ok: %', t; end $$;
create function pg_temp.refused(t text, q text) returns void language plpgsql as $$ begin
  begin execute q; exception when insufficient_privilege then raise notice 'ok: %', t; return; end; raise exception 'FAILED (allowed): %', t; end $$;
create function pg_temp.hits(q text) returns bigint language plpgsql as $$ declare n bigint; begin execute q; get diagnostics n = row_count; return n; end $$;
set role authenticated;
-- b fills in their own.
set test.me = '00000000-0000-0000-0000-000000000002';
insert into personal_setup (user_id, about, prep_on) values (auth.uid(), '{"work":"on call"}', true);
insert into day_preps (user_id, day, body) values (auth.uid(), '2027-01-05', '{"day":"Light."}');
select pg_temp.ok('b reads their own', (select count(*) from personal_setup) = 1 and (select count(*) from day_preps) = 1);
-- a, in the same home.
set test.me = '00000000-0000-0000-0000-000000000001';
select pg_temp.ok('a cannot read b''s answers or days', (select count(*) from personal_setup) = 0 and (select count(*) from day_preps) = 0);
select pg_temp.ok('a cannot change or remove them', pg_temp.hits('update personal_setup set prep_on = false') = 0 and pg_temp.hits('delete from day_preps') = 0);
select pg_temp.refused('a cannot write as b', $q$insert into day_preps (user_id, day, body) values ('00000000-0000-0000-0000-000000000002', '2027-01-06', '{}')$q$);
insert into setup_requests (for_user, asked_by) values ('00000000-0000-0000-0000-000000000002', auth.uid());
select pg_temp.refused('a cannot ask someone in another home', $q$insert into setup_requests (for_user, asked_by) values ('00000000-0000-0000-0000-000000000004', auth.uid())$q$);
select pg_temp.refused('a cannot ask in b''s name', $q$insert into setup_requests (for_user, asked_by) values ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002')$q$);
-- the display and a stranger.
set test.me = '00000000-0000-0000-0000-000000000003';
select pg_temp.ok('the display sees none of it', (select count(*) from personal_setup) + (select count(*) from day_preps) + (select count(*) from setup_requests) = 0);
select pg_temp.refused('the display cannot have a setup', $q$insert into personal_setup (user_id) values (auth.uid())$q$);
set test.me = '00000000-0000-0000-0000-000000000004';
select pg_temp.ok('a stranger sees none of it', (select count(*) from personal_setup) + (select count(*) from day_preps) + (select count(*) from setup_requests) = 0);
-- b finishes; a sees that, and can ask again.
set test.me = '00000000-0000-0000-0000-000000000002';
select pg_temp.ok('b finishes', pg_temp.hits('update setup_requests set done_at = now() where for_user = auth.uid()') = 1);
set test.me = '00000000-0000-0000-0000-000000000001';
select pg_temp.ok('a sees it is finished', (select done_at is not null from setup_requests));
insert into setup_requests (for_user, asked_by) values ('00000000-0000-0000-0000-000000000002', auth.uid()) on conflict (for_user) do update set asked_by = excluded.asked_by, asked_at = now(), done_at = null;
select pg_temp.ok('a asks again', (select done_at is null from setup_requests));
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-000000000002';
select pg_temp.ok('everything goes with the account', (select count(*) from personal_setup) + (select count(*) from day_preps) + (select count(*) from setup_requests) = 0);
\ir ../migrations/rollback/20270101120000_personal_setup.down.sql
