-- plan_suggestions / plan_runs privacy proof. Runs on a database with real
-- accounts, inside a transaction that is rolled back: nothing is kept.
-- A = the owner account (its id below), B = an active co-member of A's household,
-- C = an auth user outside it. t = a shared (compound) task of A's; t2 = a private one.
-- Any mismatch raises an exception; success ends with the row 'PASS'.
begin;

do $$
declare
  a uuid := 'bace953e-87ea-4a59-b7d7-f476fa0e8c94';
  hh uuid; b uuid; c uuid; t uuid; t2 uuid;
begin
  select household_id into hh from public.household_members where user_id = a and status = 'active' limit 1;
  select user_id into b from public.household_members where household_id = hh and status = 'active' and user_id <> a limit 1;
  select id into c from auth.users where id not in (select user_id from public.household_members where household_id = hh) limit 1;
  select id into t from public.tasks where user_id = a and scope = 'compound' limit 1;
  select id into t2 from public.tasks where user_id = a and scope = 'individual' limit 1;
  if hh is null or b is null or c is null or t is null or t2 is null then raise exception 'setup: missing household, B, C, compound or private task'; end if;
  perform set_config('t.a', a::text, true); perform set_config('t.b', b::text, true);
  perform set_config('t.c', c::text, true); perform set_config('t.task', t::text, true);
  perform set_config('t.task2', t2::text, true);
end $$;

set local role authenticated;

-- A writes one shared and one private suggestion, and a run of each scope.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$
declare rid uuid := gen_random_uuid(); n int;
begin
  insert into public.plan_suggestions (task_id, scope, part, kind, key, payload, run_id) values
    (current_setting('t.task')::uuid, 'compound', 'eat', 'idea', 'k-shared', '{}', rid),
    (current_setting('t.task')::uuid, 'individual', 'eat', 'idea', 'k-private', '{}', rid);
  insert into public.plan_runs (id, task_id, scope, status) values (rid, current_setting('t.task')::uuid, 'compound', 'ok');
  insert into public.plan_runs (task_id, scope, status) values (current_setting('t.task')::uuid, 'individual', 'ok');
  -- A shared suggestion and run on A's PRIVATE trip (20261219140000: they follow the trip).
  insert into public.plan_suggestions (task_id, scope, part, kind, key, payload, run_id)
    values (current_setting('t.task2')::uuid, 'compound', 'eat', 'idea', 'f-follow', '{}', rid);
  insert into public.plan_runs (task_id, scope, status) values (current_setting('t.task2')::uuid, 'compound', 'ok');
  select count(*) into n from public.plan_suggestions where key = 'f-follow';
  if n <> 1 then raise exception 'A should see the suggestion on their own private trip, saw %', n; end if;
  select count(*) into n from public.plan_suggestions where key like 'k-%';
  if n <> 2 then raise exception 'A should see 2 suggestions, saw %', n; end if;
  -- A cannot write as someone else.
  begin
    insert into public.plan_suggestions (user_id, task_id, scope, part, kind, key, payload, run_id)
      values (current_setting('t.b')::uuid, current_setting('t.task')::uuid, 'compound', 'eat', 'idea', 'k-forged', '{}', rid);
    raise exception 'A inserted a row as B';
  exception when insufficient_privilege then null; end;
end $$;

-- B (household member) sees the shared row and run only, and cannot touch the private one.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.b'), 'role', 'authenticated')::text, true);
do $$
declare n int; k text;
begin
  select count(*), min(key) into n, k from public.plan_suggestions where key like 'k-%';
  if n <> 1 or k <> 'k-shared' then raise exception 'B should see only k-shared, saw % (%)', n, k; end if;
  select count(*) into n from public.plan_runs where task_id = current_setting('t.task')::uuid and scope = 'individual';
  if n <> 0 then raise exception 'B saw A''s private run'; end if;
  update public.plan_suggestions set status = 'dropped' where key = 'k-private';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'B updated A''s private suggestion (% rows)', n; end if;
  update public.plan_suggestions set status = 'kept' where key = 'k-shared';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'B should update the shared suggestion, did %', n; end if;
  delete from public.plan_suggestions where key = 'k-shared';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'B deleted A''s row (% rows); delete is own-only', n; end if;
  -- B cannot take over A's shared row by rewriting its owner (20261219130000).
  begin
    update public.plan_suggestions set user_id = current_setting('t.b')::uuid where key = 'k-shared';
    raise exception 'B changed the owner of A''s shared row';
  exception when insufficient_privilege then null; end;
  -- B's upsert on the same shared key updates A's row in place; A stays the owner.
  insert into public.plan_suggestions (task_id, scope, part, kind, key, payload, run_id)
    values (current_setting('t.task')::uuid, 'compound', 'eat', 'idea', 'k-shared', '{"by":"b"}', gen_random_uuid())
    on conflict (task_id, share_key, key) do update set payload = excluded.payload, run_id = excluded.run_id;
  select count(*) into n from public.plan_suggestions where key = 'k-shared' and user_id = current_setting('t.a')::uuid and payload->>'by' = 'b';
  if n <> 1 then raise exception 'B''s upsert should update A''s shared row in place, found %', n; end if;
  -- A shared suggestion or run on A's private trip stays hidden from B, and B can't touch it.
  select count(*) into n from public.plan_suggestions where key = 'f-follow';
  if n <> 0 then raise exception 'B saw a suggestion on A''s private trip'; end if;
  select count(*) into n from public.plan_runs where task_id = current_setting('t.task2')::uuid;
  if n <> 0 then raise exception 'B saw % runs on A''s private trip', n; end if;
  update public.plan_suggestions set status = 'dropped' where key = 'f-follow';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'B updated a suggestion on A''s private trip (% rows)', n; end if;
  -- Nor can B write a suggestion onto a trip B can't see.
  begin
    insert into public.plan_suggestions (task_id, scope, part, kind, key, payload, run_id)
      values (current_setting('t.task2')::uuid, 'compound', 'eat', 'idea', 'f-forged', '{}', gen_random_uuid());
    raise exception 'B inserted a suggestion on A''s private trip';
  exception when insufficient_privilege then null; end;
  -- B's private row may share A's private key on the same trip.
  insert into public.plan_suggestions (task_id, scope, part, kind, key, payload, run_id)
    values (current_setting('t.task')::uuid, 'individual', 'eat', 'idea', 'k-private', '{}', gen_random_uuid());
  select count(*) into n from public.plan_suggestions where key = 'k-private';
  if n <> 1 then raise exception 'B should see only their own k-private, saw %', n; end if;
end $$;

-- Both private rows with the same task and key exist, one per owner.
reset role;
do $$
declare n int;
begin
  select count(distinct user_id) into n from public.plan_suggestions
    where task_id = current_setting('t.task')::uuid and key = 'k-private' and scope = 'individual';
  if n <> 2 then raise exception 'A and B should each have a private k-private, found % owners', n; end if;
end $$;
set local role authenticated;

-- C (outside the household) sees nothing and changes nothing.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.c'), 'role', 'authenticated')::text, true);
do $$
declare n int;
begin
  select count(*) into n from public.plan_suggestions where key like 'k-%';
  if n <> 0 then raise exception 'C saw % suggestions', n; end if;
  select count(*) into n from public.plan_runs where task_id = current_setting('t.task')::uuid;
  if n <> 0 then raise exception 'C saw % runs', n; end if;
  update public.plan_suggestions set status = 'dropped';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'C updated % rows', n; end if;
end $$;

reset role;
rollback;
select 'PASS' as result;
