-- Two-account check for 20261202120000_school_digest_on_mac.sql.
-- Run as ONE execute_sql call, starting with `begin;`; everything rolls back.
-- Prepend the migration body to test it before it is applied (DDL is
-- transactional). The results come back as an error, which also rolls back.
--   Scott (owner)              bace953e-87ea-4a59-b7d7-f476fa0e8c94
--   kitchen wall (display)     3dedd62a-c287-49a3-8527-a8087a0a8697
--   another household's owner  f9ff9f28-ea44-4763-9454-9eb4e4ea2ef7
--   a kid's own login          created here: a 'member' whose family member is a child
create temp table _r (name text, ok boolean);
grant all on _r to authenticated;
-- The signup allowlist trigger refuses a new auth user; pause triggers for that one row.
set local session_replication_role = replica;
insert into auth.users (id, aud, role, email) values ('00000000-0000-4000-8000-0000000000c1', 'authenticated', 'authenticated', 'kid-test@example.invalid');
set local session_replication_role = origin;
insert into public.household_members (household_id, user_id, role, status) values ('b4db75f7-5b41-46f7-8648-bfc4edab6910', '00000000-0000-4000-8000-0000000000c1', 'member', 'active');
insert into public.family_members (user_id, auth_user_id, name, initials, color, role_label)
  values ('bace953e-87ea-4a59-b7d7-f476fa0e8c94', '00000000-0000-4000-8000-0000000000c1', 'Test Kid', 'TK', 'blue', 'child');
insert into public.school_feed_messages (id, household_id, user_id, connector, source_key, source_label, message_key, sent_at, sender, text, created_at)
  values ('00000000-0000-4000-8000-0000000000a1', 'b4db75f7-5b41-46f7-8648-bfc4edab6910', 'bace953e-87ea-4a59-b7d7-f476fa0e8c94',
          'whatsapp', 'whatsapp:test', 'Test group', 'id:test-1', now(), 'Teacher', 'Spelling test Friday', '2026-12-02T16:00:00Z'),
         ('00000000-0000-4000-8000-0000000000a2', 'b4db75f7-5b41-46f7-8648-bfc4edab6910', 'bace953e-87ea-4a59-b7d7-f476fa0e8c94',
          'whatsapp', 'whatsapp:test', 'Test group', 'id:test-2', now(), 'Teacher', 'Arrived after the read', '2026-12-02T16:30:00Z');

-- (a) Scott reads them and records an event
set local role authenticated;
set local request.jwt.claims = '{"sub":"bace953e-87ea-4a59-b7d7-f476fa0e8c94","role":"authenticated"}';
insert into _r select 'a scott reads', count(*) = 2 from public.school_feed_messages where household_id = 'b4db75f7-5b41-46f7-8648-bfc4edab6910';
insert into public.school_digest_events (household_id, calendar_id, event_id, event_date, title)
  values ('b4db75f7-5b41-46f7-8648-bfc4edab6910', 'cal', 'ev-1', current_date, 'Concert');
insert into _r select 'g scott records an event', count(*) = 1 from public.school_digest_events where event_id = 'ev-1';
reset role;

-- (b) the kitchen wall reads nothing and cannot finish or record
set local role authenticated;
set local request.jwt.claims = '{"sub":"3dedd62a-c287-49a3-8527-a8087a0a8697","role":"authenticated"}';
insert into _r select 'b wall reads nothing', count(*) = 0 from public.school_feed_messages;
insert into _r select 'b2 wall reads no events', count(*) = 0 from public.school_digest_events;
do $$ begin
  perform public.finish_school_digest(current_date, 'x', '[]', 0, '2026-12-02T16:00:00Z', '00000000-0000-4000-8000-0000000000a1');
  insert into _r values ('d wall cannot finish', false);
exception when others then insert into _r values ('d wall cannot finish', sqlerrm = 'not allowed');
end $$;
do $$ begin
  insert into public.school_digest_events (household_id, calendar_id, event_id, event_date, title)
    values ('b4db75f7-5b41-46f7-8648-bfc4edab6910', 'cal', 'ev-2', current_date, 'x');
  insert into _r values ('h wall cannot record', false);
exception when others then insert into _r values ('h wall cannot record', true);
end $$;
reset role;

-- (k) a kid's own login reads nothing and cannot finish
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}';
insert into _r select 'k kid login reads nothing', count(*) = 0 from public.school_feed_messages;
do $$ begin
  perform public.finish_school_digest(current_date, 'x', '[]', 0, '2026-12-02T16:00:00Z', '00000000-0000-4000-8000-0000000000a1');
  insert into _r values ('k2 kid cannot finish', false);
exception when others then insert into _r values ('k2 kid cannot finish', sqlerrm = 'not allowed');
end $$;
reset role;

-- (c) another household reads nothing
set local role authenticated;
set local request.jwt.claims = '{"sub":"f9ff9f28-ea44-4763-9454-9eb4e4ea2ef7","role":"authenticated"}';
insert into _r select 'c other household reads nothing', count(*) = 0 from public.school_feed_messages where household_id = 'b4db75f7-5b41-46f7-8648-bfc4edab6910';
reset role;

-- (e) Scott finishes up to the first message: it is handled, the later one is not
set local role authenticated;
set local request.jwt.claims = '{"sub":"bace953e-87ea-4a59-b7d7-f476fa0e8c94","role":"authenticated"}';
insert into _r select 'e scott finishes, one marked',
  (public.finish_school_digest(current_date, 'Wed, Dec 2', '[{"source":"Test group","toDo":[],"goodToKnow":[],"chatter":""}]', 0,
    '2026-12-02T16:00:00Z', '00000000-0000-4000-8000-0000000000a1')->>'marked')::int = 1;
reset role;
insert into _r select 'e2 read message handled', handled_at is not null from public.school_feed_messages where id = '00000000-0000-4000-8000-0000000000a1';
insert into _r select 'e3 later message left for the next run', handled_at is null from public.school_feed_messages where id = '00000000-0000-4000-8000-0000000000a2';
insert into _r select 'e4 digest saved', count(*) = 1 from public.school_digests where date_label = 'Wed, Dec 2' and user_id = 'bace953e-87ea-4a59-b7d7-f476fa0e8c94' and created_at = now();

-- (f) finishing the same cutoff again marks nothing, saves nothing, and fails
set local role authenticated;
set local request.jwt.claims = '{"sub":"bace953e-87ea-4a59-b7d7-f476fa0e8c94","role":"authenticated"}';
do $$ begin
  perform public.finish_school_digest(current_date, 'again', '[]', 0, '2026-12-02T16:00:00Z', '00000000-0000-4000-8000-0000000000a1');
  insert into _r values ('f repeat finish fails', false);
exception when others then insert into _r values ('f repeat finish fails', sqlerrm like 'nothing to mark%');
end $$;
reset role;
insert into _r select 'f2 no second digest', count(*) = 0 from public.school_digests where date_label = 'again';

do $$ begin raise exception 'RESULTS %', (select string_agg(name || '=' || case when ok then 'ok' else 'FAIL' end, '; ' order by name) from _r); end $$;
