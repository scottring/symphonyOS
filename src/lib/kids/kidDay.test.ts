import { describe, expect, it, vi } from 'vitest'
import { changedBlocks, copyBlocks, dayAt, dayLeads, draftFromTalk, earnedOn, minutesFor, planProblem, readBlocks, starterBlocks, type KidDay, type KidDayDraft } from './kidDay'
import { readKidDays, saveKidDay } from './useKidDay'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const at = (h: number, m = 0) => new Date(2026, 11, 31, h, m)
const b = (id: string, start: string, what = id, earns = true) => ({ id, start, what, goal: '', earns })
const day = (over: Partial<KidDay> = {}): KidDay => ({
  day: '2026-12-31', earnsFor: '2027-01-01', tomorrow: 'Home all day', marks: { ball: 20, dinner: 0 },
  blocks: [b('home', '16:30', 'Snack', false), b('ball', '17:00'), b('dinner', '18:00'), b('book', '19:00'), b('bed', '20:00', 'Bed', false)], ...over,
})
const draft = (d = day()): KidDayDraft => ({ blocks: d.blocks, tomorrow: d.tomorrow, earnsFor: d.earnsFor, marks: d.marks })

describe('a kid’s day', () => {
  it('knows what is now, until when, and what is next', () => {
    const n = dayAt(day().blocks, at(17, 20))
    expect([n.current?.id, n.until, n.next.map((x) => x.id)]).toEqual(['ball', '18:00', ['dinner', 'book', 'bed']])
    expect(dayAt(day().blocks, at(15)).current).toBeNull()
    expect(dayAt(day().blocks, at(21)).until).toBeNull()
  })

  it('leads the tablet from an hour before until bed', () => {
    expect([at(15, 29), at(15, 30), at(19, 59), at(20)].map((t) => dayLeads(day(), t))).toEqual([false, true, true, false])
    expect(dayLeads(null, at(17))).toBe(false)
  })

  it('counts an evening for the next day, with that day’s own, up to two hours', () => {
    const next = day({ day: '2027-01-01', earnsFor: '2027-01-01', blocks: [b('a', '09:00'), b('c', '10:00')], marks: { a: 20, c: 10 } })
    expect(minutesFor('2026-12-31', [day(), next])).toBe(0)
    expect(minutesFor('2027-01-01', [day(), next])).toBe(50)
    const many = day({ blocks: Array.from({ length: 9 }, (_, i) => b(`x${i}`, `0${i}:00`)), marks: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`x${i}`, 20 as const])) })
    expect(minutesFor('2027-01-01', [many])).toBe(120)
    expect(earnedOn(day({ marks: { gone: 20, ball: 10 } }))).toBe(10)
  })

  it('an evening started late leaves out what is over', () => {
    expect(starterBlocks('evening', at(18, 40)).map((x) => [x.start, x.earns])).toEqual([['18:40', false], ['19:00', true], ['20:00', false]])
    expect(starterBlocks('evening', at(12)).map((x) => x.start)[0]).toBe('16:30')
    expect(starterBlocks('long', at(11, 30)).map((x) => x.start)[0]).toBe('11:00')
    expect(starterBlocks('long', null)).toHaveLength(9)
    for (const k of ['long', 'evening'] as const) for (let h = 0; h < 24; h++) expect(planProblem(starterBlocks(k, at(h, 7)))).toBeNull()
  })

  it('another like it starts with new parts, so nothing is marked', () => {
    const copy = copyBlocks(day())
    expect(copy.map((x) => x.what)).toEqual(day().blocks.map((x) => x.what))
    expect(copy.some((x) => day().blocks.some((y) => y.id === x.id))).toBe(false)
  })

  it('reads a plan defensively', () => {
    expect(readBlocks([{ id: 'x', start: '18:00', what: 'B' }, null, { id: 'y', start: 'noon', what: 'C' }, { id: 'z', start: '09:00', what: 'A', earns: false }]).map((x) => [x.id, x.earns])).toEqual([['z', false], ['x', true]])
    expect(readBlocks('nope')).toEqual([])
  })
})

describe('changing the day by talking', () => {
  const said = (blocks: unknown[], extra = {}) => ({ reply: 'Pushed it back.', blocks, tomorrow: 'Home all day', earns_for: 'tomorrow', ...extra })

  it('moves and adds parts, and says which changed', () => {
    const got = draftFromTalk(said([...draft().blocks.slice(0, 3), { ...b('book', '19:15') }, { start: '19:45', what: 'Bath', goal: 'I hop in.', earns: true }, draft().blocks[4]]), draft(), '2026-12-31')!
    expect(got.draft.blocks.map((x) => [x.start, x.what])).toEqual([['16:30', 'Snack'], ['17:00', 'ball'], ['18:00', 'dinner'], ['19:15', 'book'], ['19:45', 'Bath'], ['20:00', 'Bed']])
    const bath = got.draft.blocks.find((x) => x.what === 'Bath')!
    expect(changedBlocks(draft(), got.draft)).toEqual(new Set(['book', bath.id]))
  })

  it('never takes minutes away: an hour already marked stays where it was, with at least what it earned', () => {
    const got = draftFromTalk(said([{ ...b('ball', '20:30', 'Timeout'), minutes: 0 }, b('book', '17:00')], { earns_for: 'today' }), draft(), '2026-12-31')!
    expect(got.draft.blocks.filter((x) => x.id === 'ball')).toEqual([b('ball', '17:00')])
    expect(got.draft.marks).toEqual({ ball: 20, dinner: 0 })
    expect(got.draft.blocks.some((x) => x.id === 'dinner')).toBe(true)
    expect(got.draft.earnsFor).toBe('2027-01-01')
    expect(planProblem(got.draft.blocks)).toBeNull()
  })

  it('marks an hour when told how it went, but not one that can’t earn', () => {
    const got = draftFromTalk(said(draft().blocks.map((x) => (x.id === 'book' ? { ...x, minutes: 10 } : x.id === 'bed' ? { ...x, minutes: 20 } : x))), draft(), '2026-12-31')!
    expect(got.draft.marks).toEqual({ ball: 20, dinner: 0, book: 10 })
  })

  it('refuses a day it can’t use', () => {
    for (const bad of [null, {}, said([]), said([{ start: '25:00', what: 'x' }]), said([{ start: '18:00', what: ' ' }]), { ...said([b('a', '09:00')]), reply: '' }]) {
      expect(draftFromTalk(bad, { blocks: [], marks: {}, tomorrow: '', earnsFor: '2026-12-31' }, '2026-12-31')).toBeNull()
    }
  })
})

describe('saving', () => {
  it('sends only the hours this grown-up marked, so another phone’s are left alone', async () => {
    const calls: [string, unknown][] = []
    const client = { from: (t: string) => ({ upsert: async (rows: unknown) => { calls.push([t, rows]); return { error: null } } }) }
    expect(await saveKidDay('k', 'dad', '2026-12-31', { ...draft(), marks: { ball: 20, book: 10 } }, { ball: 20 }, client as never)).toBe(true)
    expect(calls[0]).toEqual(['kid_days', expect.objectContaining({ user_id: 'dad', family_member_id: 'k', earns_for: '2027-01-01' })])
    expect(calls[1][1]).toEqual([expect.objectContaining({ block_id: 'book', minutes: 10 })])
  })

  it('a failed read is not an empty day', async () => {
    const q: Record<string, unknown> = { then: (ok: (v: unknown) => void) => ok({ data: null, error: { message: 'down' } }) }
    for (const m of ['select', 'eq', 'gte', 'lte', 'order']) q[m] = () => q
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await readKidDays('k', '2026-12-31', 1, { from: () => q } as never)).toBeNull()
  })
})
