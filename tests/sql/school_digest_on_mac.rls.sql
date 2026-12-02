-- Two-account check for 20261202120000_school_digest_on_mac.sql.
-- Run as ONE execute_sql call, starting with `begin;`; everything rolls back. Prepend the migration
-- body to test it before it is applied (DDL is transactional).
--   Scott (owner)              bace953e-87ea-4a59-b7d7-f476fa0e8c94
--   kitchen wall (display)     3dedd62a-c287-49a3-8527-a8087a0a8697
--   another household's owner  f9ff9f28-ea44-4763-9454-9eb4e4ea2ef7
create temp table _r (name text, ok boolean);
grant all on _r to authenticated;
insert into public.school_feed_messages (id, household_id, user_id, connector, source_key, source_label, message_key, sent_at, sender, text)
  values ('00000000-0000-4000-8000-0000000000a1', 'b4db75f7-5b41-46f7-8648-bfc4edab6910', 'bace953e-87ea-4a59-b7d7-f476fa0e8c94',
          'whatsapp', 'whatsapp:test', 'Test group', 'id:test-1', now(), 'Teacher', 'Spelling test Friday');

-- (a) Scott reads it
set local role authenticated;
set local request.jwt.claims = '{"sub":"bace953e-87ea-4a59-b7d7-f476fa0e8c94","role":"authenticated"}';
insert into _r select 'a scott reads', count(*) = 1 from public.school_feed_messages where id = '00000000-0000-4000-8000-0000000000a1';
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
  perform public.finish_school_digest(current_date, 'x', '[]', 0, array['00000000-0000-4000-8000-0000000000a1']::uuid[]);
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

-- (c) another household reads nothing
set local role authenticated;
set local request.jwt.claims = '{"sub":"f9ff9f28-ea44-4763-9454-9eb4e4ea2ef7","role":"authenticated"}';
insert into _r select 'c other household reads nothing', count(*) = 0 from public.school_feed_messages where household_id = 'b4db75f7-5b41-46f7-8648-bfc4edab6910';
reset role;

-- (e) Scott finishes: a digest row, the message handled
set local role authenticated;
set local request.jwt.claims = '{"sub":"bace953e-87ea-4a59-b7d7-f476fa0e8c94","role":"authenticated"}';
insert into _r select 'e scott finishes', public.finish_school_digest(current_date, 'Wed, Dec 2', '[{"source":"Test group","toDo":[],"goodToKnow":[],"chatter":""}]', 0, array['00000000-0000-4000-8000-0000000000a1']::uuid[]) is not null;
reset role;
insert into _r select 'e2 message handled', handled_at is not null from public.school_feed_messages where id = '00000000-0000-4000-8000-0000000000a1';
insert into _r select 'e3 digest saved', count(*) = 1 from public.school_digests where date_label = 'Wed, Dec 2' and user_id = 'bace953e-87ea-4a59-b7d7-f476fa0e8c94' and created_at = now();

-- (f) a second finish leaves an earlier handled mark alone
update public.school_feed_messages set handled_at = '2000-01-01' where id = '00000000-0000-4000-8000-0000000000a1';
set local role authenticated;
set local request.jwt.claims = '{"sub":"bace953e-87ea-4a59-b7d7-f476fa0e8c94","role":"authenticated"}';
select public.finish_school_digest(current_date, 'again', '[]', 0, array['00000000-0000-4000-8000-0000000000a1']::uuid[]);
reset role;
insert into _r select 'f handled mark kept', handled_at = '2000-01-01' from public.school_feed_messages where id = '00000000-0000-4000-8000-0000000000a1';

-- The results come back as an error, which also rolls the whole run back.
do $$ begin raise exception 'RESULTS %', (select string_agg(name || '=' || case when ok then 'ok' else 'FAIL' end, '; ' order by name) from _r); end $$;
