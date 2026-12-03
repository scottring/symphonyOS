-- 110_family_lists_shared.test.sql
-- Proof for 20261203120000_family_lists_shared.sql: a Family list is shared
-- with the owner's household (read the list; read, add, tick, remove items),
-- a private list is not, nobody else can touch either, and only the owner can
-- rename or delete the list. Setup runs as postgres; client calls run as
-- `authenticated` with a JWT carrying "sub". Ends in ROLLBACK.
-- Prints one row per check; every row must read pass.
begin;

create temp table ids (k text primary key, v uuid) on commit drop;
create temp table results (n serial, check_name text, pass boolean) on commit drop;
grant all on ids, results to authenticated;
grant usage on sequence results_n_seq to authenticated;

do $$
declare o uuid := gen_random_uuid(); m uuid := gen_random_uuid(); x uuid := gen_random_uuid();
  h1 uuid; h2 uuid; fam uuid; priv uuid; fam_item uuid; priv_item uuid;
begin
  insert into auth.users (id, email, aud, role) values
    (o, 'symphony-110-o@gmail.com', 'authenticated', 'authenticated'),
    (m, 'symphony-110-m@gmail.com', 'authenticated', 'authenticated'),
    (x, 'symphony-110-x@gmail.com', 'authenticated', 'authenticated');
  insert into public.households (owner_id) values (o) returning id into h1;
  insert into public.households (owner_id) values (x) returning id into h2;
  insert into public.household_members (household_id, user_id, role, status) values
    (h1, o, 'owner', 'active'), (h1, m, 'member', 'active'), (h2, x, 'owner', 'active');
  insert into public.lists (user_id, title, visibility) values (o, 'Groceries', 'family') returning id into fam;
  insert into public.lists (user_id, title, visibility) values (o, 'Shows to watch', 'self') returning id into priv;
  insert into public.list_items (user_id, list_id, text) values (o, fam, 'milk') returning id into fam_item;
  insert into public.list_items (user_id, list_id, text) values (o, priv, 'a show') returning id into priv_item;
  insert into ids values ('o', o), ('m', m), ('x', x), ('fam', fam), ('priv', priv), ('fam_item', fam_item), ('priv_item', priv_item);
end $$;

set local role authenticated;

do $$
declare o uuid := (select v from ids where k = 'o'); m uuid := (select v from ids where k = 'm'); x uuid := (select v from ids where k = 'x');
  fam uuid := (select v from ids where k = 'fam'); priv uuid := (select v from ids where k = 'priv');
  fam_item uuid := (select v from ids where k = 'fam_item'); priv_item uuid := (select v from ids where k = 'priv_item');
  n int; ok boolean;
begin
  -- Household member
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from lists where id = fam; insert into results (check_name, pass) values ('member sees Family list', n = 1);
  select count(*) into n from lists where id = priv; insert into results (check_name, pass) values ('member does not see private list', n = 0);
  select count(*) into n from list_items where list_id = fam; insert into results (check_name, pass) values ('member sees Family list items', n = 1);
  select count(*) into n from list_items where list_id = priv; insert into results (check_name, pass) values ('member does not see private items', n = 0);
  begin insert into list_items (user_id, list_id, text) values (m, fam, 'bread'); ok := true; exception when others then ok := false; end;
  insert into results (check_name, pass) values ('member can add to Family list', ok);
  begin insert into list_items (user_id, list_id, text) values (m, priv, 'x'); ok := false; exception when others then ok := true; end;
  insert into results (check_name, pass) values ('member cannot add to private list', ok);
  begin insert into list_items (user_id, list_id, text) values (o, fam, 'x'); ok := false; exception when others then ok := true; end;
  insert into results (check_name, pass) values ('member cannot add as the owner', ok);
  update list_items set is_checked = true where id = fam_item; get diagnostics n = row_count;
  insert into results (check_name, pass) values ('member can tick a Family item', n = 1);
  update list_items set text = 'x' where id = priv_item; get diagnostics n = row_count;
  insert into results (check_name, pass) values ('member cannot edit a private item', n = 0);
  delete from list_items where id = priv_item; get diagnostics n = row_count;
  insert into results (check_name, pass) values ('member cannot delete a private item', n = 0);
  begin update list_items set list_id = priv where id = fam_item; get diagnostics n = row_count; ok := n = 0; exception when others then ok := true; end;
  insert into results (check_name, pass) values ('member cannot move an item into a private list', ok);
  update lists set title = 'x' where id = fam; get diagnostics n = row_count;
  insert into results (check_name, pass) values ('member cannot rename the Family list', n = 0);
  delete from lists where id = fam; get diagnostics n = row_count;
  insert into results (check_name, pass) values ('member cannot delete the Family list', n = 0);

  -- Someone in another household
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  select count(*) into n from lists where id in (fam, priv); insert into results (check_name, pass) values ('outsider sees neither list', n = 0);
  select count(*) into n from list_items where list_id in (fam, priv); insert into results (check_name, pass) values ('outsider sees no items', n = 0);
  begin insert into list_items (user_id, list_id, text) values (x, fam, 'x'); ok := false; exception when others then ok := true; end;
  insert into results (check_name, pass) values ('outsider cannot add to Family list', ok);

  -- Owner
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  select count(*) into n from list_items where list_id = fam; insert into results (check_name, pass) values ('owner sees member''s addition', n = 2);
  select count(*) into n from list_items where list_id = priv; insert into results (check_name, pass) values ('owner still sees private items', n = 1);

  -- Hidden from the member: shared list disappears for them
  update lists set hidden_from = array[m::text] where id = fam;
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  select count(*) into n from lists where id = fam; insert into results (check_name, pass) values ('hidden_from hides the list from the member', n = 0);
end $$;

reset role;
select n, check_name, case when pass then 'pass' else 'FAIL' end as result from results order by n;

rollback;
