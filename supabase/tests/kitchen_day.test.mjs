// Run with PGLITE_MODULE pointing to an installed @electric-sql/pglite
// package directory, or omit it when the package is installed locally.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const { PGlite } = require(process.env.PGLITE_MODULE || '@electric-sql/pglite')
const migration = await readFile(new URL('../migrations/20261229140000_kitchen_day.sql', import.meta.url), 'utf8')
const uuid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const household = uuid(101)
const otherHousehold = uuid(102)
const familyMember = uuid(103)

test('kitchen publishing and reading require the same active household display', async (t) => {
  const db = new PGlite()
  try {
    // Minimal upstream schema and auth identity. The feed RPCs and grants
    // below are loaded from the migration itself.
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql as $$
        select nullif(current_setting('test.viewer', true), '')::uuid
      $$;
      create table public.household_members (
        user_id uuid, household_id uuid, role text, status text,
        primary key (user_id, household_id)
      );
      create table public.household_displays (
        user_id uuid primary key, household_id uuid, revoked_at timestamptz,
        family_member_id uuid, layout text
      );
    `)
    await db.exec(migration)
    const { rows: [{ date }] } = await db.query("select (now() at time zone 'America/New_York')::date::text as date")
    const board = { date, revision: 2, items: [{ time: 540, len: 60, name: 'Read together' }] }

    async function fixture(n, options = {}) {
      const viewer = uuid(n)
      const secret = n.toString(16).padStart(64, '0')
      const digest = createHash('sha256').update(secret, 'utf8').digest('hex')
      await db.exec('reset role')
      await db.query('insert into auth.users (id) values ($1)', [viewer])
      if (options.display !== false) {
        await db.query(
          'insert into public.household_displays values ($1, $2, $3, $4, $5)',
          [viewer, household, options.revoked ? new Date().toISOString() : null, options.familyMember ?? null, options.layout ?? null]
        )
      }
      if (options.membership !== false) {
        await db.query(
          'insert into public.household_members values ($1, $2, $3, $4)',
          [viewer, options.memberHousehold ?? household, options.role ?? 'display', options.status ?? 'active']
        )
      }
      await db.query(
        "insert into private.kitchen_days values ($1, decode($2, 'hex'), $3, 1, '[]'::jsonb)",
        [viewer, digest, options.date ?? date]
      )
      return { viewer, secret }
    }

    async function asPublisher(secret) {
      await db.exec('set role anon')
      await db.query("select set_config('request.headers', $1, false)", [JSON.stringify(secret ? { 'x-kitchen-key': secret } : {})])
    }
    async function asReader(viewer) {
      await db.exec('set role authenticated')
      await db.query("select set_config('test.viewer', $1, false)", [viewer])
    }
    const publish = async (day = board) => (await db.query('select public.publish_kitchen_day($1) as accepted', [JSON.stringify(day)])).rows[0].accepted
    const read = async (viewer) => (await db.query('select public.read_kitchen_day($1) as day', [viewer])).rows[0].day

    const kitchen = await fixture(1)
    const secondKitchen = await fixture(2)
    await t.test('the dedicated key can publish to its own screen and only that screen can read', async () => {
      await asPublisher()
      assert.equal(await publish(), false)
      await asPublisher(kitchen.secret)
      assert.equal(await publish(), true)
      assert.equal(await publish(), true)
      assert.equal(await publish({ ...board, revision: 1 }), false)
      await assert.rejects(read(kitchen.viewer), { code: '42501' })
      await asReader(secondKitchen.viewer)
      assert.equal(await read(kitchen.viewer), null)
      assert.deepEqual((await read(secondKitchen.viewer)).items, [])
      await asReader(kitchen.viewer)
      assert.deepEqual(await read(kitchen.viewer), board)
      await assert.rejects(db.query('select * from private.kitchen_days'), { code: '42501' })
      await assert.rejects(
        db.query('select private.is_active_kitchen_display($1)', [kitchen.viewer]),
        { code: '42501' }
      )
    })

    await t.test('the reader hides a prior day while the key can publish today', async () => {
      const display = await fixture(20, { date: '2000-01-01' })
      await asReader(display.viewer)
      assert.equal(await read(display.viewer), null)
      await asPublisher(display.secret)
      assert.equal(await publish(), true)
      await asReader(display.viewer)
      assert.deepEqual(await read(display.viewer), board)
    })

    const ineligibleDisplays = [
      ['without a display row', { display: false }],
      ['without a household membership', { membership: false }],
      ['with membership in another household', { memberHousehold: otherHousehold }],
      ['with an adult household role', { role: 'admin' }],
      ['with an inactive household membership', { status: 'inactive' }],
      ['with a family member assignment', { familyMember }],
      ['with a kid layout', { layout: 'trail' }],
      ['with a revoked display row', { revoked: true }],
    ]
    for (const [index, [description, options]] of ineligibleDisplays.entries()) {
      await t.test(`denies the correct login and key for a provisioned user ${description}`, async () => {
        const display = await fixture(index + 3, options)
        await asPublisher(display.secret)
        assert.equal(await publish(), false)
        await asReader(display.viewer)
        assert.equal(await read(display.viewer), null)
      })
    }

    await t.test('revocation takes effect while the same login and key are retained', async () => {
      await db.exec('reset role')
      await db.query('delete from public.household_members where user_id = $1 and household_id = $2', [kitchen.viewer, household])
      await db.query('update public.household_displays set revoked_at = now() where user_id = $1', [kitchen.viewer])
      await asReader(kitchen.viewer)
      assert.equal(await read(kitchen.viewer), null)
      await asPublisher(kitchen.secret)
      assert.equal(await publish({ ...board, revision: 3 }), false)
    })
  } finally {
    await db.close()
  }
})
