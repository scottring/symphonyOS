import { describe, expect, it } from 'vitest'
import { call, connect, fakeDb } from './testkit.ts'
import { toClock } from './routines.ts'

const NOW = () => new Date('2026-12-10T15:00:00Z') // Thu Dec 10, 10 AM Eastern
const SCOTT = { id: 'm-scott', user_id: 'u-1', auth_user_id: null }
const KALEB = { id: 'm-kaleb', user_id: 'u-1', auth_user_id: null }

describe('symphony_create_routine', () => {
  it('makes skating one repeating item: five Tuesdays at 4:30, shared with the family', async () => {
    const { db, tables } = fakeDb({ family_members: [{ ...SCOTT, auth_user_id: 'u-1' }, KALEB], routines: [] })
    const client = await connect({ db, userId: 'u-1', now: NOW })
    const out = await call(client, 'symphony_create_routine', {
      name: 'Ice skating',
      repeat: { frequency: 'weekly', days: ['tue'], starts_on: '2026-12-01', times: 5 },
      time: '4:30 PM',
      context: 'family',
      assigned_to_all: ['m-kaleb'],
      show_on_week: true,
    })
    const row = (tables.routines as Record<string, unknown>[])[0]
    expect(row).toMatchObject({
      user_id: 'u-1',
      name: 'Ice skating',
      recurrence_pattern: { type: 'weekly', days: ['tue'], start_date: '2026-12-01', end_date: '2026-12-29' },
      time_of_day: '16:30:00',
      visibility: 'active',
      show_on_timeline: true,
      show_on_week: true,
      context: 'family',
      scope: 'compound',
      assigned_to: 'm-kaleb',
      assigned_to_all: ['m-kaleb'],
    })
    expect(out.repeats).toBe('Every Tue from Tue, Dec 1 until Tue, Dec 29')
    expect(out.next).toEqual(['2026-12-15', '2026-12-22', '2026-12-29'])
  })

  it('a personal routine with no one named is the caller\'s own and private', async () => {
    const { db, tables } = fakeDb({ family_members: [{ ...SCOTT, auth_user_id: 'u-1' }, KALEB], routines: [] })
    const client = await connect({ db, userId: 'u-1', now: NOW })
    await call(client, 'symphony_create_routine', { name: 'Stretch', repeat: { frequency: 'daily' } })
    expect((tables.routines as Record<string, unknown>[])[0]).toMatchObject({
      assigned_to: 'm-scott', assigned_to_all: ['m-scott'], scope: 'individual',
      recurrence_pattern: { type: 'daily', start_date: '2026-12-10' },
    })
  })

  it('refuses a bad repeat or time without writing anything', async () => {
    const { db, tables } = fakeDb({ family_members: [], routines: [] })
    const client = await connect({ db, userId: 'u-1', now: NOW })
    const bad = await call(client, 'symphony_create_routine', { name: 'x', repeat: { frequency: 'weekly', days: ['someday'] } })
    expect(bad.isError).toBe(true)
    const badTime = await call(client, 'symphony_create_routine', { name: 'x', repeat: { frequency: 'daily' }, time: 'teatime' })
    expect(badTime.isError).toBe(true)
    expect(tables.routines).toEqual([])
  })
})

describe('symphony_list_routines', () => {
  const skating = {
    id: 'r-skate', name: 'Ice skating', visibility: 'active', time_of_day: '16:30:00',
    recurrence_pattern: { type: 'weekly', days: ['tue'], start_date: '2026-12-01', end_date: '2026-12-29' },
  }
  const trash = { id: 'r-trash', name: 'Trash out', visibility: 'active', recurrence_pattern: { type: 'weekly', days: ['mon', 'tue', 'wed', 'thu', 'fri'] } }
  const weeds = { id: 'r-weeds', name: 'Weed the yard', visibility: 'active', recurrence_pattern: { type: 'weekend' } }
  const oldLessons = { id: 'r-old', name: 'Piano', visibility: 'active', recurrence_pattern: { type: 'weekly', days: ['wed'], end_date: '2026-06-01' } }

  it('on a day: what comes up, with that day\'s status; unknown rules set apart', async () => {
    const { db } = fakeDb({
      routines: [skating, trash, weeds, oldLessons],
      actionable_instances: [{ entity_id: 'r-skate', status: 'skipped' }],
    })
    const client = await connect({ db, userId: 'u-1', now: NOW })
    const out = await call(client, 'symphony_list_routines', { on_date: '2026-12-22' })
    expect(out.routines.map((r: { name: string; status: string }) => [r.name, r.status])).toEqual([
      ['Ice skating', 'skipped'],
      ['Trash out', 'pending'],
    ])
    expect(out.check_in_app.map((r: { name: string }) => r.name)).toEqual(['Weed the yard'])
  })

  it('skating is not on after its last Tuesday', async () => {
    const { db } = fakeDb({ routines: [skating], actionable_instances: [] })
    const client = await connect({ db, userId: 'u-1', now: NOW })
    const out = await call(client, 'symphony_list_routines', { on_date: '2027-01-05' })
    expect(out.count).toBe(0)
  })

  it('leaves ended series out unless asked', async () => {
    const { db } = fakeDb({ routines: [skating, oldLessons] })
    const client = await connect({ db, userId: 'u-1', now: NOW })
    expect((await call(client, 'symphony_list_routines', {})).routines.map((r: { name: string }) => r.name)).toEqual(['Ice skating'])
    const all = await call(client, 'symphony_list_routines', { include_ended: true })
    expect(all.routines.find((r: { name: string }) => r.name === 'Piano').ended).toBe(true)
  })
})

describe('symphony_update_routine', () => {
  it('ends_on alone keeps the rest of the rule', async () => {
    const { db, chains } = fakeDb({
      routines: [{ id: 'r-skate', name: 'Ice skating', visibility: 'active', recurrence_pattern: { type: 'weekly', days: ['tue'], start_date: '2026-12-01' } }],
    })
    const client = await connect({ db, userId: 'u-1', now: NOW })
    await call(client, 'symphony_update_routine', { id: 'r-skate', ends_on: '2026-12-15' })
    const update = chains.filter((c) => c.table === 'routines').flatMap((c) => c.calls).find((c) => c[0] === 'update')!
    expect(update[1]).toEqual({ recurrence_pattern: { type: 'weekly', days: ['tue'], start_date: '2026-12-01', end_date: '2026-12-15' } })
  })

  it('moving it to family re-derives who can see it', async () => {
    const { db, chains } = fakeDb({
      family_members: [{ ...SCOTT, auth_user_id: 'u-1' }],
      routines: [{ id: 'r-1', name: 'Walk Jax', visibility: 'active', context: 'personal', recurrence_pattern: { type: 'daily' } }],
    })
    const client = await connect({ db, userId: 'u-1', now: NOW })
    await call(client, 'symphony_update_routine', { id: 'r-1', context: 'family' })
    const update = chains.filter((c) => c.table === 'routines').flatMap((c) => c.calls).find((c) => c[0] === 'update')!
    expect(update[1]).toEqual({ context: 'family', scope: 'compound' })
  })
})

describe('symphony_mark_routine_day', () => {
  const skating = { id: 'r-skate', name: 'Ice skating', recurrence_pattern: { type: 'weekly', days: ['tue'], start_date: '2026-12-01', end_date: '2026-12-29' } }

  it('skips one Tuesday and leaves the series alone', async () => {
    const { db, chains } = fakeDb({ routines: [skating], actionable_instances: [] })
    const client = await connect({ db, userId: 'u-1', now: NOW })
    const out = await call(client, 'symphony_mark_routine_day', { id: 'r-skate', date: '2026-12-22', status: 'skipped' })
    expect(out).toMatchObject({ name: 'Ice skating', date: '2026-12-22', status: 'skipped' })
    const insert = chains.filter((c) => c.table === 'actionable_instances').flatMap((c) => c.calls).find((c) => c[0] === 'insert')!
    expect(insert[1]).toMatchObject({ user_id: 'u-1', entity_type: 'routine', entity_id: 'r-skate', date: '2026-12-22', status: 'skipped', completed_at: null })
    expect(chains.filter((c) => c.table === 'routines').flatMap((c) => c.calls).some((c) => c[0] === 'update')).toBe(false)
  })

  it('refuses a day the routine does not come up', async () => {
    const { db } = fakeDb({ routines: [skating], actionable_instances: [] })
    const client = await connect({ db, userId: 'u-1', now: NOW })
    const out = await call(client, 'symphony_mark_routine_day', { id: 'r-skate', date: '2026-12-23', status: 'completed' })
    expect(out.isError).toBe(true)
  })
})

describe('toClock', () => {
  it.each([['16:30', '16:30'], ['4:30 PM', '16:30'], ['4pm', '16:00'], ['12:15 am', '00:15'], ['25:00', null], ['noonish', null]])('%s', (input, want) => {
    expect(toClock(input)).toBe(want)
  })
})
