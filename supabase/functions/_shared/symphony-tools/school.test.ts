import { describe, expect, it } from 'vitest'
import { call, connect, fakeDb } from './testkit.ts'

// Wed Dec 2 2026, 9:30pm in New York.
const NOW = () => new Date('2026-12-03T02:30:00Z')
const household = () => ({
  household_members: [{ household_id: 'h-1', user_id: 'u-1' }],
  households: { timezone: 'America/New_York' },
  family_members: [
    { id: 'f-scott', name: 'Scott', role_label: 'parent', is_full_user: true },
    { id: 'f-kaleb', name: 'Kaleb', role_label: 'child', is_full_user: false },
    { id: 'f-ella', name: 'Ella', role_label: 'child', is_full_user: false },
  ],
  tasks: [] as Record<string, unknown>[],
  notices: [] as Record<string, unknown>[],
})
const spelling = { kind: 'homework', title: 'Spelling test — study list 5', for: ['Kaleb'], due: '2026-12-04', source: '3rd grade', source_quote: 'Spelling test Friday', confidence: 0.9 }

describe('school tools', () => {
  it('school_messages returns unhandled messages oldest first across days, grouped by source', async () => {
    const t = { ...household(), school_feed_messages: [
      { id: 'm1', connector: 'whatsapp', source_label: '3rd grade', sent_at: '2026-11-30T14:00:00Z', created_at: '2026-11-30T14:05:00Z', sender: 'Ms. A', text: 'Field trip Monday' },
      { id: 'm2', connector: 'classdojo', source_label: 'Ella class', sent_at: '2026-12-01T15:00:00Z', created_at: '2026-12-01T15:05:00Z', sender: 'Mr. B', text: 'Reading log' },
      { id: 'm3', connector: 'whatsapp', source_label: '3rd grade', sent_at: '2026-12-02T16:00:00Z', created_at: '2026-12-02T16:05:00Z', sender: 'Ms. A', text: 'Spelling test Friday' },
    ] }
    const { db, chains } = fakeDb(t)
    const res = await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_school_messages', {})
    const q = chains.find((c) => c.table === 'school_feed_messages')!.calls
    expect(q).toContainEqual(['is', 'handled_at', null])
    expect(q).toContainEqual(['eq', 'household_id', 'h-1'])
    expect(q).toContainEqual(['order', 'created_at', { ascending: true }])
    expect(q).toContainEqual(['order', 'id', { ascending: true }])
    expect(res.today).toBe('2026-12-02')
    expect(res.children).toEqual([{ id: 'f-kaleb', name: 'Kaleb' }, { id: 'f-ella', name: 'Ella' }])
    expect(res.sources.map((s: { label: string }) => s.label)).toEqual(['3rd grade', 'Ella class'])
    expect(res.sources[0].messages.map((m: { id: string }) => m.id)).toEqual(['m1', 'm3'])
    expect(res.sources[0].messages[0].local).toBe('Mon Nov 30, 9:00 AM')
    // The cutoff finish uses: the last row in stored order.
    expect(res.read_until).toEqual({ created_at: '2026-12-02T16:05:00Z', id: 'm3' })
  })

  it('school_messages shows messages in the order they were sent, whatever order they were stored in', async () => {
    const t = { ...household(), school_feed_messages: [
      { id: 'late', connector: 'whatsapp', source_label: 'g', sent_at: '2026-12-02T16:00:00Z', created_at: '2026-12-02T16:01:00Z', sender: 'A', text: 'b' },
      { id: 'early', connector: 'whatsapp', source_label: 'g', sent_at: '2026-12-01T09:00:00Z', created_at: '2026-12-02T16:02:00Z', sender: 'A', text: 'a' },
    ] }
    const { db } = fakeDb(t)
    const res = await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_school_messages', {})
    expect(res.sources[0].messages.map((m: { id: string }) => m.id)).toEqual(['early', 'late'])
    expect(res.read_until).toEqual({ created_at: '2026-12-02T16:02:00Z', id: 'early' })
  })

  it('school_messages with since_hours reads recent rows whether handled or not', async () => {
    const { db, chains } = fakeDb({ ...household(), school_feed_messages: [] })
    await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_school_messages', { since_hours: 30 })
    const q = chains.find((c) => c.table === 'school_feed_messages')!.calls
    expect(q.some((c) => c[0] === 'is')).toBe(false)
    expect(q).toContainEqual(['gte', 'created_at', '2026-12-01T20:30:00.000Z'])
  })

  it('add_homework writes planHomework rows as the signed-in person', async () => {
    const { db, chains } = fakeDb(household())
    const res = await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_add_homework', { items: [spelling] })
    const insert = chains.find((c) => c.table === 'tasks' && c.calls.some((x) => x[0] === 'insert'))!.calls.find((x) => x[0] === 'insert')![1] as Record<string, unknown>[]
    expect(insert[0]).toMatchObject({ user_id: 'u-1', category: 'homework', needed_on: '2026-12-04', scheduled_for: '2026-12-04T12:00:00.000Z', assigned_to: 'f-kaleb', context: 'family' })
    expect(res.added).toEqual([{ title: spelling.title, for: ['Kaleb'], due: '2026-12-04', kind: 'homework' }])
  })

  it('add_homework twice adds nothing the second time', async () => {
    const { db, chains } = fakeDb(household())
    const client = await connect({ db, userId: 'u-1', now: NOW })
    await call(client, 'symphony_add_homework', { items: [spelling] })
    const res = await call(client, 'symphony_add_homework', { items: [{ ...spelling, title: 'Study for spelling test list 5' }] })
    expect(res.added).toEqual([])
    expect(res.skipped).toEqual([{ title: 'Study for spelling test list 5', reason: 'duplicate' }])
    expect(chains.filter((c) => c.calls.some((x) => x[0] === 'insert'))).toHaveLength(1)
  })

  it('add_homework retried after the kids finished the work adds nothing', async () => {
    const t = household()
    t.tasks.push({ title: spelling.title, assigned_to: 'f-kaleb', assigned_to_all: null, category: 'homework', completed: true, completed_at: '2026-12-02T20:00:00Z' })
    const { db } = fakeDb(t)
    const res = await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_add_homework', { items: [spelling] })
    expect(res.added).toEqual([])
    expect(res.skipped).toEqual([{ title: spelling.title, reason: 'duplicate' }])
  })

  it('add_homework adds work again when the same title was finished over 3 days ago (a weekly reading log)', async () => {
    const t = household()
    t.tasks.push({ title: spelling.title, assigned_to: 'f-kaleb', assigned_to_all: null, category: 'homework', completed: true, completed_at: '2026-11-26T20:00:00Z' })
    const { db } = fakeDb(t)
    const res = await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_add_homework', { items: [spelling] })
    expect(res.added).toHaveLength(1)
  })

  it('a refused write comes back as an error, not a success', async () => {
    const { db } = fakeDb(household(), { failWrite: 'tasks' })
    const res = await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_add_homework', { items: [spelling] })
    expect(res.isError).toBe(true)
    expect(res.error).toMatch(/homework insert failed/)
  })

  it('add_homework skips low confidence and work for nobody in the household', async () => {
    const { db } = fakeDb(household())
    const res = await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_add_homework', {
      items: [{ ...spelling, confidence: 0.3 }, { ...spelling, title: 'Bake sale', for: ['Scott'] }],
    })
    expect(res.skipped).toEqual([{ title: spelling.title, reason: 'low confidence' }, { title: 'Bake sale', reason: 'no child' }])
  })

  it('add_homework dry_run inserts nothing but reports what it would add', async () => {
    const { db, chains } = fakeDb(household())
    const res = await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_add_homework', { items: [spelling], dry_run: true })
    expect(res.added).toHaveLength(1)
    expect(res.dry_run).toBe(true)
    expect(chains.some((c) => c.calls.some((x) => x[0] === 'insert'))).toBe(false)
  })

  it('post_notice posts for a child on the household day', async () => {
    const { db, chains } = fakeDb(household())
    const res = await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_post_notice', { text: 'Pajama day Friday', child_id: 'f-ella', sender_label: 'Ella class' })
    expect(res).toEqual({ posted: true })
    const insert = chains.find((c) => c.table === 'notices' && c.calls.some((x) => x[0] === 'insert'))!.calls.find((x) => x[0] === 'insert')![1]
    expect(insert).toEqual({ user_id: 'u-1', family_member_id: 'f-ella', text: 'Pajama day Friday', sender_label: 'Ella class', received_on: '2026-12-02' })
  })

  it('post_notice skips a repeat for the same child within 14 days', async () => {
    const t = household()
    t.notices.push({ text: 'Friday is pajama day', family_member_id: 'f-ella', received_on: '2026-11-30' })
    const { db, chains } = fakeDb(t)
    const res = await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_post_notice', { text: 'Pajama day this Friday', child_id: 'f-ella', sender_label: 'Ella class' })
    expect(res).toEqual({ posted: false, reason: 'duplicate' })
    expect(chains.find((c) => c.table === 'notices')!.calls).toContainEqual(['gte', 'received_on', '2026-11-18'])
    expect(chains.some((c) => c.calls.some((x) => x[0] === 'insert'))).toBe(false)
  })

  it('post_notice refuses a child who is not in the household', async () => {
    const { db } = fakeDb(household())
    const res = await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_post_notice', { text: 'x', child_id: 'f-stranger', sender_label: 'y' })
    expect(res.error).toMatch(/not a child in this household/)
  })

  it('post_notice dry_run inserts nothing', async () => {
    const { db, chains } = fakeDb(household())
    const res = await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_post_notice', { text: 'Early dismissal Friday', sender_label: 'School', dry_run: true })
    expect(res).toEqual({ posted: false, dry_run: true, would_post: true })
    expect(chains.some((c) => c.calls.some((x) => x[0] === 'insert'))).toBe(false)
  })

  it('record_school_event upserts on calendar_id,event_id', async () => {
    const { db, chains } = fakeDb(household())
    await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_record_school_event', {
      calendar_id: 'cal', event_id: 'ev-1', event_date: '2026-12-11', title: 'Winter concert', source_quote: 'Concert Dec 11', status: 'active',
    })
    const up = chains.find((c) => c.table === 'school_digest_events')!.calls.find((x) => x[0] === 'upsert')!
    expect(up[1]).toMatchObject({ household_id: 'h-1', calendar_id: 'cal', event_id: 'ev-1', event_date: '2026-12-11', status: 'active' })
    expect(up[2]).toEqual({ onConflict: 'calendar_id,event_id' })
  })

  it('list_school_events lists active events from days_back on', async () => {
    const { db, chains } = fakeDb({ ...household(), school_digest_events: [] })
    await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_list_school_events', {})
    const q = chains.find((c) => c.table === 'school_digest_events')!.calls
    expect(q).toContainEqual(['eq', 'status', 'active'])
    expect(q).toContainEqual(['gte', 'event_date', '2026-10-03'])
  })

  it('finish_school_digest marks up to the cutoff and sums to_do_count', async () => {
    const { db, rpcs } = fakeDb(household())
    const sections = [
      { source: '3rd grade', toDo: [{ title: 'a' }, { title: 'b' }], goodToKnow: [], chatter: '' },
      { source: 'Ella class', toDo: [{ title: 'c', when: 'Fri' }], goodToKnow: ['x'], chatter: 'Photos.' },
    ]
    const res = await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_finish_school_digest', {
      digest_date: '2026-12-02', date_label: 'Wed, Dec 2', sections, read_until: { created_at: '2026-12-02T16:05:00Z', id: 'm3' },
    })
    expect(rpcs).toEqual([['finish_school_digest', {
      p_digest_date: '2026-12-02', p_date_label: 'Wed, Dec 2', p_sections: sections, p_to_do_count: 3,
      p_until_created_at: '2026-12-02T16:05:00Z', p_until_id: 'm3',
    }]])
    expect(res).toEqual({ digest_id: 'digest-1', marked: 3 })
  })

  it('finish_school_digest that marked nothing is an error', async () => {
    const { db } = fakeDb(household(), { rpcData: { digest_id: 'digest-1', marked: 0 } })
    const res = await call(await connect({ db, userId: 'u-1', now: NOW }), 'symphony_finish_school_digest', {
      digest_date: '2026-12-02', date_label: 'Wed, Dec 2', sections: [], read_until: { created_at: '2026-12-02T16:05:00Z', id: 'm3' },
    })
    expect(res.isError).toBe(true)
  })
})
