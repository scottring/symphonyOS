// Disposable local PostgreSQL check for migrations 20261231170000_kid_days.sql
// 20270101170000_kid_deals.sql and 20270102120000_kid_rewards.sql.
//
// Run: node scripts/test-kid-days.mjs --pg-bin /opt/homebrew/opt/postgresql@17/bin
//
// A throwaway cluster on a private socket with stub auth and a minimal schema;
// never contacts a remote database. Proves who may read and write a kid's day.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const flag = process.argv.indexOf('--pg-bin')
if (flag < 0 || !process.argv[flag + 1]) throw new Error('Pass --pg-bin pointing to local initdb, pg_ctl and psql binaries.')
const bin = process.argv[flag + 1]
const root = mkdtempSync(join(tmpdir(), 'kid-days-'))
const cluster = join(root, 'cluster')
const sql = (text) => execFileSync(join(bin, 'psql'), ['-h', root, '-p', '55452', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-X', '-q', '-t', '-A', '-c', text], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const file = (name) => readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const [DAD, MOM, OTHER, WALL, KTAB, ETAB, H1, H2, KALEB, ELLA, THEIRS] = [1, 2, 3, 4, 5, 6, 11, 12, 21, 22, 23].map(id)
const as = (user, text) => sql(`set role authenticated; set request.jwt.claim.sub = '${user}'; ${text}`)
const refused = (user, text) => { try { as(user, text) } catch (e) { assert.match(String(e.stderr), /row-level security|permission denied|violates/); return } assert.fail(`should be refused: ${text}`) }
const plan = (owner, kid, day = '2027-01-02') => `insert into public.kid_days(user_id, family_member_id, day, blocks, earns_for) values ('${owner}','${kid}','${day}','[]','${day}')`
const mark = (owner, kid, block, m) => `insert into public.kid_day_marks(user_id, family_member_id, day, block_id, minutes) values ('${owner}','${kid}','2027-01-02','${block}',${m})`
let n = 0, up = false
const check = (name, run) => { run(); n++; console.log(`PASS ${name}`) }
try {
  execFileSync(join(bin, 'initdb'), ['-D', cluster, '-U', 'postgres', '--auth=trust', '--no-locale'], { stdio: 'ignore' })
  execFileSync(join(bin, 'pg_ctl'), ['-D', cluster, '-l', join(root, 'log'), '-o', `-k ${root} -h '' -p 55452`, '-w', 'start'], { stdio: 'ignore', env: { ...process.env, LC_ALL: 'C' } })
  up = true
  sql(`create role anon; create role authenticated; create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table public.household_members(household_id uuid, user_id uuid, role text, status text default 'active');
    create table public.household_displays(user_id uuid, family_member_id uuid, revoked_at timestamptz);
    create table public.family_members(id uuid primary key, user_id uuid not null);
    grant select on public.family_members to authenticated;
    create function public.is_display() returns boolean language sql stable security definer as $$ select exists(select 1 from public.household_members where user_id = auth.uid() and role = 'display' and status = 'active') $$;
    create function public.my_household_user_ids() returns setof uuid language sql stable security definer as $$ select auth.uid() union select b.user_id from public.household_members a join public.household_members b using (household_id) where a.user_id = auth.uid() and a.status = 'active' and b.status = 'active' $$;
    create function public.my_display_member() returns uuid language sql stable security definer as $$ select family_member_id from public.household_displays where user_id = auth.uid() and revoked_at is null and public.is_display() limit 1 $$;
    insert into auth.users values ('${DAD}'),('${MOM}'),('${OTHER}'),('${WALL}'),('${KTAB}'),('${ETAB}');
    insert into public.household_members values ('${H1}','${DAD}','owner'),('${H1}','${MOM}','member'),('${H2}','${OTHER}','owner'),('${H1}','${WALL}','display'),('${H1}','${KTAB}','display'),('${H1}','${ETAB}','display');
    insert into public.household_displays values ('${WALL}',null,null),('${KTAB}','${KALEB}',null),('${ETAB}','${ELLA}',null);
    insert into public.family_members values ('${KALEB}','${DAD}'),('${ELLA}','${DAD}'),('${THEIRS}','${OTHER}');`)
  const up1 = file('20261231170000_kid_days.sql')
  sql(up1); sql(up1)
  check('applies, and applies again', () => {})
  check('either grown-up starts a day and marks an hour', () => { as(DAD, plan(DAD, KALEB)); as(MOM, mark(DAD, KALEB, 'a', 20)); as(MOM, `update public.kid_days set tomorrow = 'Home' where family_member_id = '${KALEB}'`); assert.equal(as(DAD, 'select tomorrow from public.kid_days'), 'Home') })
  check('saving a changed plan keeps the marks', () => { as(DAD, `${plan(DAD, KALEB)} on conflict (family_member_id, day) do update set blocks = excluded.blocks`); assert.equal(as(DAD, 'select minutes from public.kid_day_marks'), '20') })
  check('the kid’s own tablet reads the day', () => assert.equal(as(KTAB, 'select (select count(*) from public.kid_days) + (select count(*) from public.kid_day_marks)'), '2'))
  check('the kid’s own tablet can’t change it', () => {
    refused(KTAB, mark(DAD, KALEB, 'b', 20)); refused(KTAB, plan(DAD, KALEB, '2027-01-03'))
    as(KTAB, 'update public.kid_day_marks set minutes = 0'); as(KTAB, 'delete from public.kid_days'); assert.equal(as(DAD, 'select minutes from public.kid_day_marks'), '20')
  })
  for (const [who, u] of [['the kitchen wall', WALL], ['another kid’s tablet', ETAB], ['another household', OTHER]]) check(`${who} sees nothing`, () => assert.equal(as(u, 'select (select count(*) from public.kid_days) + (select count(*) from public.kid_day_marks)'), '0'))
  const up2 = file('20270101170000_kid_deals.sql')
  const D1 = id(31), D2 = id(32)
  const deal = (owner, kid, did = D1) => `insert into public.kid_deals(id, user_id, family_member_id, day, title, promises, earns_for) values ('${did}','${owner}','${kid}','2027-01-02','Up late','{I stay in bed}','2027-01-03')`
  const agree = (u, at = '(select words_at from public.kid_deals where id = \'' + D1 + '\')') => as(u, `select public.agree_kid_deal('${D1}', ${at})`)
  const agreed = () => as(DAD, `select agreed_at is not null from public.kid_deals where id = '${D1}'`)
  sql(up2); sql(up2)
  check('deals: either grown-up makes, changes and closes one', () => { as(MOM, deal(DAD, KALEB)); as(DAD, deal(DAD, ELLA, D2)); as(DAD, `update public.kid_deals set worth = 40 where id = '${D1}'`); assert.equal(as(MOM, `select worth from public.kid_deals where id = '${D1}'`), '40') })
  check('deals: the kid’s own tablet sees only its own', () => assert.equal(as(KTAB, 'select string_agg(id::text, \',\') from public.kid_deals'), D1))
  check('deals: the wall, another kid’s tablet and another household can’t see it or agree', () => { for (const u of [WALL, ETAB, OTHER]) { assert.equal(as(u, `select count(*) from public.kid_deals where id = '${D1}'`), '0'); assert.throws(() => agree(u, 'now()'), (e) => /No such deal/.test(String(e.stderr))) } assert.equal(agreed(), 'f') })
  check('deals: an agreement to older words doesn’t count', () => { assert.equal(agree(KTAB, "'2020-01-01'"), 'f'); assert.equal(agreed(), 'f') })
  check('deals: the kid agrees on their tablet; changing the deal asks again', () => { assert.equal(agree(KTAB), 't'); assert.equal(agreed(), 't'); as(DAD, `update public.kid_deals set promises = '{I stay in bed,I read}' where id = '${D1}'`); assert.equal(agreed(), 'f'); assert.equal(agree(KTAB), 't') })
  check('deals: saying how it went keeps the agreement', () => { as(MOM, `update public.kid_deals set outcome = 'did', closed_at = now() where id = '${D1}'`); assert.equal(agreed(), 't') })
  check('deals: a tablet can’t write one or say how it went', () => { refused(KTAB, deal(DAD, KALEB, id(33))); as(KTAB, "update public.kid_deals set outcome = 'not'"); as(KTAB, 'delete from public.kid_deals'); assert.equal(as(DAD, `select outcome from public.kid_deals where id = '${D1}'`), 'did') })
  check('deals: another household can’t write, nor point one at our kid', () => { refused(OTHER, deal(DAD, KALEB, id(34))); refused(OTHER, deal(OTHER, KALEB, id(34))); refused(DAD, deal(DAD, THEIRS, id(34))) })
  check('notes: grown-ups only, not even the kid’s own tablet', () => {
    const note = (o, k) => `insert into public.kid_day_notes(user_id, family_member_id, day, note) values ('${o}','${k}','2027-01-02','Ball first helped')`
    as(DAD, note(DAD, KALEB)); assert.equal(as(MOM, 'select note from public.kid_day_notes'), 'Ball first helped')
    for (const u of [KTAB, ETAB, WALL, OTHER]) assert.equal(as(u, 'select count(*) from public.kid_day_notes'), '0')
    refused(KTAB, note(DAD, KALEB)); refused(OTHER, note(OTHER, KALEB))
  })
  check('deals: signed out sees nothing and can’t agree', () => { assert.throws(() => sql('set role anon; select * from public.kid_deals')); assert.throws(() => sql(`set role anon; select public.agree_kid_deal('${D1}', now())`)) })
  check('an unpaired tablet stops seeing it', () => { sql(`update public.household_displays set revoked_at = now() where user_id = '${KTAB}'`); assert.equal(as(KTAB, 'select count(*) from public.kid_days'), '0') })
  check('another household can’t write, nor point a row at our kid', () => { refused(OTHER, plan(DAD, KALEB, '2027-01-04')); refused(OTHER, plan(OTHER, KALEB, '2027-01-04')); refused(DAD, plan(DAD, THEIRS)); refused(OTHER, mark(OTHER, KALEB, 'z', 20)) })
  check('only 0, 10 or 20', () => refused(DAD, mark(DAD, KALEB, 'c', 60)))
  const up3 = file('20270102120000_kid_rewards.sql'); sql(up3); sql(up3)
  check('rewards: a part can earn up to 60, and nothing odd', () => { for (const [i, m] of [30, 40, 60].entries()) as(DAD, mark(DAD, KALEB, `w${i}`, m)); refused(DAD, mark(DAD, KALEB, 'x', 50)); refused(DAD, mark(DAD, KALEB, 'x', 120)); refused(KTAB, mark(DAD, KALEB, 'x', 40)); assert.equal(as(DAD, 'select minutes from public.kid_day_marks where block_id = \'a\''), '20') })
  check('rewards: rolling back never lowers what was earned', () => { assert.throws(() => sql(file('rollback/20270102120000_kid_rewards.down.sql'))); assert.equal(as(DAD, 'select max(minutes) from public.kid_day_marks'), '60') })
  check('signed out sees nothing', () => assert.throws(() => sql('set role anon; select * from public.kid_days')))
  check('deals roll back', () => { sql(file('rollback/20270101170000_kid_deals.down.sql')); assert.equal(sql("select to_regclass('public.kid_deals') is null"), 't') })
  check('rolls back', () => { sql(file('rollback/20261231170000_kid_days.down.sql')); assert.equal(sql("select to_regclass('public.kid_days') is null"), 't') })
  console.log(`${n} checks passed`)
} finally {
  if (up) execFileSync(join(bin, 'pg_ctl'), ['-D', cluster, '-m', 'immediate', 'stop'], { stdio: 'ignore' })
  rmSync(root, { recursive: true, force: true })
}
