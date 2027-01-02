import { describe, expect, it } from 'vitest'
import { draftFromTalk } from '@/lib/kids/kidDay'
import { changeSetFromInput } from './changeSet.ts'
import { LIVE_KIDS_PROMPT, LIVE_KIDS_REWARDS_PROMPT, type KidsNow, kidChanges, kidsPrefix, pendingItem, pendingKids, readKids, withKidOps, withKidsTool } from './kidChanges.ts'
import { COMPANY_RULES, HAPPENED_RULES, kidCoachRequest } from './kidCoach.ts'
import { LIVE_DAY_TOOLS, liveDayFrom } from './liveDay.ts'

const LIAM = '11111111-1111-4111-8111-111111111111', MAYA = '22222222-2222-4222-8222-222222222222', DEAL = '33333333-3333-4333-8333-333333333333'
const T = '2027-01-01', TM = '2027-01-02'
const part = (id: string, start: string, what: string, earns = true) => ({ id, start, what, goal: `I do ${what}.`, earns })
const now = (): KidsNow => ({
  today: T, now: '14:10', kids: [{ id: LIAM, name: 'Liam', owner: 'o1' }, { id: MAYA, name: 'Maya', owner: 'o1' }],
  saved: {
    [LIAM]: {
      days: [{ day: T, blocks: [part('a', '13:00', 'Reading'), part('b', '17:00', 'Dinner'), part('c', '20:00', 'Bed', false)], earns_for: T, tomorrow: 'School' }],
      marks: [{ day: T, block_id: 'a', minutes: 10 }],
      deals: [{ id: DEAL, day: T, title: 'Friends over', promises: ['I take turns.'], always_ok: 'I can ask for help.', worth: 20, earns_for: T, agreed_at: null, outcome: null }],
      notes: [{ day: T, note: 'Slow morning.' }],
    },
    [MAYA]: { days: [], marks: [], deals: [], notes: [] },
  },
})
const run = (items: unknown, pending: Record<string, unknown>[] = []) => {
  const r = kidChanges(items, pending, now())
  if ('error' in r) throw new Error(r.error)
  return r.changes
}
const err = (items: unknown, pending: Record<string, unknown>[] = []) => (kidChanges(items, pending, now()) as { error?: string }).error

describe('kid changes on the live day', () => {
  it('gives the final words of the whole day, and what was there', () => {
    const [c, ...more] = run([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'b', start: '17:30' }] } }])
    expect(more).toEqual([])
    expect(c).toMatchObject({ kind: 'day', kidName: 'Liam', owner: 'o1', day: T })
    expect(c.plan!.blocks.map((b) => `${b.start} ${b.what} ${b.goal}`)).toEqual(['13:00 Reading I do Reading.', '17:30 Dinner I do Dinner.', '20:00 Bed I do Bed.'])
    expect(c.planWas!.blocks[1].start).toBe('17:00')
  })

  it('keeps a marked hour and its minutes, and lets its time be put right', () => {
    const [c] = run([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'a', start: '15:00', what: 'Chores', minutes: 0 }, { id: 'b', minutes: 20 }], remove: ['a'], minutes_for: 'day_after' } }])
    expect(c.plan).toMatchObject({ marks: { a: 10, b: 20 }, earnsFor: TM })
    expect(c.plan!.blocks[0]).toMatchObject({ id: 'a', start: '15:00', what: 'Reading', goal: 'I do Reading.' })
  })

  it('puts right a part already over when told what happened, and keeps it through the next turn', () => {
    const c = run([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'a', start: '12:15' }, { start: '14:00', what: 'Free time at home', goal: 'I find something to do.', earns: false }] } }])
    const times = (x: typeof c) => x[0].plan!.blocks.map((b) => `${b.start} ${b.what}`)
    expect(times(c)).toEqual(['12:15 Reading', '14:00 Free time at home', '17:00 Dinner', '20:00 Bed'])
    expect(c[0].plan!.marks).toEqual({ a: 10 })
    expect(times(run([], [pendingItem(c[0], T)]))).toEqual(times(c))
    for (const says of [LIVE_KIDS_PROMPT, HAPPENED_RULES]) expect(says).toContain('A note alone is never the answer')
  })

  it('pauses earning while friends are there: nothing to mark, and minutes already given stay', () => {
    const off = { goal: 'Just fun.', earns: false }
    const [c] = run([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'a', ...off }, { id: 'b', ...off, minutes: 20 }] } }])
    expect(c.plan!.marks).toEqual({ a: 10 })
    expect(c.plan!.blocks.map((b) => b.earns)).toEqual([true, false, false])
    for (const says of [LIVE_KIDS_PROMPT, COMPANY_RULES]) expect(says).toContain('pause during a playdate')
  })

  it('draws the same day as the Kids\' day page would', () => {
    const patch = [{ id: 'b', start: '18:00', goal: 'I clear my place.' }, { start: '16:00', what: 'Play with Ana', goal: 'I take turns.', earns: true }]
    const [c] = run([{ kid: LIAM, day: { when: 'today', blocks: patch } }])
    const was = { blocks: c.planWas!.blocks, tomorrow: 'School', earnsFor: T, marks: { a: 10 as const } }
    const page = draftFromTalk({ reply: 'ok', blocks: [was.blocks[0], { ...was.blocks[1], ...patch[0] }, patch[1], was.blocks[2]] }, was, T)!.draft
    const words = (bs: { start: string; what: string; goal: string; earns: boolean }[]) => bs.map((b) => [b.start, b.what, b.goal, b.earns])
    expect(words(c.plan!.blocks)).toEqual(words(page.blocks))
    expect([c.plan!.marks, c.plan!.earnsFor, c.plan!.tomorrow]).toEqual([page.marks, page.earnsFor, page.tomorrow])
  })

  it('refuses what it cannot place, by name', () => {
    expect(err([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'b', start: '20:00' }] } }])).toMatch(/two parts at 20:00: "Dinner" and "Bed"|"Bed" and "Dinner"/)
    expect(err([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'zz', start: '18:00' }] } }])).toMatch(/no part with id zz/)
    expect(err([{ kid: LIAM, day: { when: 'friday', blocks: [] } }])).toMatch(/today or tomorrow/)
    expect(err([{ kid: 'someone', note: 'x' }])).toMatch(/Liam/)
    expect(err([{ kid: MAYA, day: { when: 'today', blocks: [] } }])).toMatch(/empty/)
  })

  it('makes a part count for more, adds a prize, and scores it against its worth', () => {
    const [c] = run([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'b', worth: 40, prize: 'I pick tonight\'s game.' }] } }])
    expect(c.plan!.blocks[1]).toMatchObject({ id: 'b', what: 'Dinner', worth: 40, prize: 'I pick tonight\'s game.' })
    // It survives the next turn, and can be taken back to the usual.
    const again = run([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'b', minutes: 20 }] } }], [pendingItem(c, T)])[0]
    expect(again.plan).toMatchObject({ marks: { a: 10, b: 20 } })
    expect(again.plan!.blocks[1]).toMatchObject({ worth: 40, prize: 'I pick tonight\'s game.' })
    expect(run([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'b', worth: 20, prize: '' }] } }], [pendingItem(c, T)])).toEqual([])
    expect(err([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'b', worth: 40, minutes: 10 }] } }])).toMatch(/0, 20 or 40/)
    expect(err([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'b', minutes: 40 }] } }])).toMatch(/0, 10 or 20/)
    // One already marked keeps what it was worth.
    expect(run([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'a', worth: 60 }, { id: 'b', start: '17:30' }] } }])[0].plan!.blocks[0]).not.toHaveProperty('worth')
  })

  it('no screens today: minutes already earned move to tomorrow, and never back', () => {
    const [c] = run([{ kid: LIAM, day: { when: 'today', minutes_for: 'day_after' } }])
    expect(c.plan).toMatchObject({ earnsFor: '2027-01-02', marks: { a: 10 } })
    expect(run([{ kid: LIAM, day: { when: 'today', minutes_for: 'same_day', blocks: [{ id: 'b', start: '17:30' }] } }], [pendingItem(c, T)])[0].plan!.earnsFor).toBe('2027-01-02')
  })

  it('offers worth and prizes only to an app that shows them', () => {
    const tools = [{ name: 'symphony_propose_changes', description: '', input_schema: { properties: {} } }]
    expect(JSON.stringify(withKidsTool(tools, true))).toContain('"prize"')
    expect(JSON.stringify(withKidsTool(tools))).not.toContain('"prize"')
    expect(liveDayFrom({ date: T, kids: true, rewards: true }, true)).toEqual({ date: T, kids: true, rewards: true })
    expect(liveDayFrom({ date: T, rewards: true }, true)).toEqual({ date: T })
    for (const rule of ['Never raise what something takes after it has begun', 'exactly like this: Idea:', 'Never food, comfort, sleep', 'Never anything for a dry night', 'because of a wet night or an accident', 'never the reason']) expect(LIVE_KIDS_REWARDS_PROMPT).toContain(rule)
  })

  it('keeps what is waiting when something else is added, and its new ids', () => {
    const first = run([{ kid: LIAM, day: { when: 'today', blocks: [{ start: '15:00', what: 'Play with Ana', goal: 'I take turns.' }] } }, { kid: MAYA, note: 'Happy with Ana here.' }])
    const card = { state: 'pending', kids: JSON.parse(JSON.stringify(first)) }
    const again = run([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'b', start: '18:00' }] } }], pendingKids(card, T))
    expect(again.map((c) => `${c.kidName} ${c.kind}`)).toEqual(['Liam day', 'Maya note'])
    expect(again[0].plan!.blocks.map((b) => b.start)).toEqual(['13:00', '15:00', '18:00', '20:00'])
    expect(again[0].plan!.blocks[1].id).toBe(first[0].plan!.blocks.find((b) => b.start === '15:00')!.id)
    expect(pendingKids({ ...card, state: 'approved' }, T)).toEqual([])
    expect(pendingKids(card, '2027-01-03')).toEqual([])
    expect(pendingKids({ state: 'pending', kids: [{ kind: 'day' }, 4, null] }, T)).toEqual([])
  })

  it('carries a day, a removal, a mark and the day after through the draft unchanged', () => {
    const c = run([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'a', minutes: 20 }], remove: ['b'], day_after: 'Zoo' } }])
    expect(run([], pendingKids({ state: 'pending', kids: c }, T))).toEqual(c)
    expect(pendingItem(c[0], T)).toEqual({ kid: LIAM, day: { when: 'today', blocks: [{ id: 'a', minutes: 20 }], remove: ['b'], day_after: 'Zoo' } })
  })

  it('makes, revises and closes deals, and joins a note to the day\'s', () => {
    const deal = { title: 'Ana stays for dinner', promises: ['I take turns.'], always_ok: '', worth: 20, when: 'today', minutes_for: 'day_after' }
    const made = run([{ kid: LIAM, deal }])
    expect(made[0].deal).toMatchObject({ earnsFor: TM, alwaysOk: expect.stringContaining('help') })
    const revised = run([{ kid: LIAM, deal: { ...deal, worth: 40 } }], made.map((c) => pendingItem(c, T)))
    expect(revised).toHaveLength(1)
    expect(revised[0].deal).toMatchObject({ id: made[0].deal!.id, worth: 40 })
    const [o, n] = run([{ kid: LIAM, outcomes: [{ id: DEAL, outcome: 'help' }], note: 'Breaks helped with Ana.' }])
    expect(o).toMatchObject({ kind: 'outcome', outcome: 'help' })
    expect(n).toMatchObject({ kind: 'note', note: 'Slow morning. Breaks helped with Ana.', noteWas: 'Slow morning.' })
    expect(pendingItem(n, T).note).toBe('Breaks helped with Ana.')
  })

  it('says nothing changed when nothing did', () => {
    expect(run([{ kid: LIAM, day: { when: 'today', blocks: [{ id: 'b', start: '17:00' }] } }])).toEqual([])
  })

  it('joins the parent\'s own changes, or stands alone', () => {
    const alone = changeSetFromInput({}, 'k', { kids: true })
    expect('set' in alone && withKidOps(alone.set, run([{ kid: LIAM, note: 'x' }]), T, false)).toMatchObject({ title: '1 change', ops: [{ key: 'k:kid0', op: 'kid_note' }] })
    expect(changeSetFromInput({}, 'k')).toHaveProperty('error')
    // The model can't name one itself.
    expect(changeSetFromInput({ ops: [{ op: 'kid_day' }] }, 'k', { kids: true })).toHaveProperty('error')
  })

  it('the facts leave out the parent\'s calendar', () => {
    const p = kidsPrefix(now(), [])
    expect(p).toContain('Liam')
    expect(p).not.toContain('parent_calendar')
  })

  it('offers kids on the draft tool only, without changing the shared one', () => {
    const tool = { name: 'symphony_propose_changes', description: 'd', input_schema: { properties: { ops: {} }, required: ['ops'] } }
    const [t, other] = withKidsTool([tool, { name: 'x' }]) as unknown as [typeof tool, unknown]
    expect(t.input_schema.properties).toHaveProperty('kids')
    expect(tool.input_schema.properties).not.toHaveProperty('kids')
    expect(other).toEqual({ name: 'x' })
    expect(LIVE_DAY_TOOLS.has('symphony_propose_changes')).toBe(true)
  })

  it('reads kids only, once each, and stops when a day can\'t be read', async () => {
    const db = (fail: boolean) => ({ from: (table: string) => {
      const data = table === 'family_members'
        ? [{ id: 'p', name: 'Sam', role_label: 'parent', user_id: 'o1' }, { id: LIAM, name: 'Liam Ray', role_label: 'family', user_id: 'o1' }, { id: MAYA, name: 'liam ray', role_label: 'family', user_id: 'o2' }]
        : table === 'kid_days' ? [{ family_member_id: LIAM, day: T, blocks: [] }] : []
      const q: Record<string, unknown> = { then: (ok: (v: unknown) => void) => ok(fail && table === 'kid_days' ? { data: null, error: { message: 'no' } } : { data, error: null }) }
      for (const m of ['select', 'order', 'in', 'gte', 'lte', 'limit']) q[m] = () => q
      return q
    } })
    const k = await readKids(db(false), T, '10:00')
    expect(k!.kids).toEqual([{ id: LIAM, name: 'Liam', owner: 'o1' }])
    expect(k!.saved[LIAM].days).toHaveLength(1)
    await expect(readKids(db(true), T, '10:00')).rejects.toThrow('no')
  })
})

describe('the live day offers the kids only to an app that asks', () => {
  it('reads the flag', () => {
    expect(liveDayFrom({ date: T, kids: true }, true)).toEqual({ date: T, kids: true })
    expect(liveDayFrom({ date: T }, true)).toEqual({ date: T })
  })
  it('both conversations know what to do when friends are here', () => {
    expect(LIVE_KIDS_PROMPT).toContain('When other kids are around')
    expect(JSON.stringify(kidCoachRequest({ kid: LIAM, today: T, now: '10:00', weather: '', draft: null, talk: [{ role: 'user', content: 'hi' }] }, { name: 'Liam', facts: {}, unread: [] }, '', 'm'))).toContain('When other kids are around')
  })
})
