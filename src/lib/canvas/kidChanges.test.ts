import { describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
import type { ApplyResult } from './applyChangeSet'
import { changeCardNote, opScope, type ChangeOp, type ChangeSet } from './changeCard'
import { applyWithKids, type KidStore } from './kidChanges'
import { kidLines, type KidChange, type KidDealWords, type KidPlan } from './kidWords'
import type { DealOutcome } from '@/lib/kids/kidDeals'

const T = '2027-01-05'
const part = (id: string, start: string, what: string) => ({ id, start, what, goal: `I do ${what}.`, earns: true })
const was: KidPlan = { blocks: [part('a', '15:00', 'Reading'), part('b', '18:00', 'Dinner')], tomorrow: '', earnsFor: T, marks: { a: 10 } }
const plan: KidPlan = { ...was, blocks: [was.blocks[0], { ...was.blocks[1], start: '18:30' }], marks: { a: 20 } }
const who = { kidId: 'k', kidName: 'Liam', owner: 'o', day: T }
const day: KidChange = { kind: 'day', ...who, plan, planWas: was }
const deal: KidDealWords = { id: 'd', day: T, title: 'Ana is here', promises: ['I take turns.'], alwaysOk: 'I can ask for help.', worth: 20, earnsFor: T }
const note: KidChange = { kind: 'note', ...who, note: 'Slow start. Breaks helped.', noteWas: 'Slow start.' }
const op = (kid: KidChange, i = 0): ChangeOp => ({ key: `kid${i}`, op: `kid_${kid.kind}`, title: `Liam ${kid.kind}`, kid })
const own: ChangeOp = { key: 'mine', op: 'add', title: 'Guitar' }
const set = (...ops: ChangeOp[]): ChangeSet => ({ key: 's', title: 't', ops })

/** A tablet's worth of rows, in memory. `fail` names the call that is refused. */
function house(start: { plan?: KidPlan; deal?: KidDealWords & { outcome?: DealOutcome }; note?: string } = {}, fail = '') {
  const db = structuredClone({ plan: start.plan, deal: start.deal, note: start.note ?? '' })
  const log: string[] = []
  const does = (name: string, f: () => void) => async () => { log.push(name); if (name === fail) throw new Error('no'); f() }
  const store: KidStore = {
    day: async () => structuredClone(db.plan),
    saveDay: (_, p) => does('saveDay', () => { db.plan = { ...structuredClone(p), marks: db.plan?.marks ?? {} } })(),
    dropDay: () => does('dropDay', () => { db.plan = undefined })(),
    mark: (_, id, m) => does('mark', () => { if (m === null) delete db.plan!.marks[id]; else db.plan!.marks[id] = m })(),
    deal: async () => structuredClone(db.deal),
    addDeal: (_, d) => does('addDeal', () => { db.deal = { ...d } })(), setDeal: (_, d) => does('setDeal', () => { db.deal = { ...db.deal, ...d } })(),
    dropDeal: () => does('dropDeal', () => { db.deal = undefined })(),
    close: (_, o) => does('close', () => { db.deal = { ...db.deal!, outcome: o ?? undefined } })(),
    note: async () => db.note, saveNote: (_, n) => does('saveNote', () => { db.note = n })(),
  }
  return { db, log, store }
}
const rest = (log: string[], result?: ApplyResult) => vi.fn(async (): Promise<ApplyResult> => { log.push('mine'); return result ?? { ok: true, ids: ['mine'], undo: async () => { log.push('mine back'); return true } } })

describe('one Save for the parent\'s day and a kid\'s', () => {
  it('saves the parent\'s first, the kid\'s last, and one Undo puts both back', async () => {
    const h = house({ plan: was, note: 'Slow start.' })
    const mine = rest(h.log)
    const r = await applyWithKids(set(op(day), own, op(note, 1)), mine, h.store)
    expect(r).toMatchObject({ ok: true, ids: ['mine', 'kid0', 'kid1'] })
    expect(mine).toHaveBeenCalledWith(expect.objectContaining({ ops: [own] }))
    expect(h.log).toEqual(['mine', 'saveDay', 'mark', 'saveNote'])
    expect(h.db).toMatchObject({ plan, note: note.note })
    expect(await (r as { undo: () => Promise<boolean> }).undo()).toBe(true)
    expect(h.db).toMatchObject({ plan: was, note: 'Slow start.' })
    expect(h.log.at(-1)).toBe('mine back')
  })

  it('leaves the kid alone when the parent\'s part fails, and both when the kid\'s does', async () => {
    const a = house({ plan: was })
    expect(await applyWithKids(set(op(day), own), rest(a.log, { ok: false, reason: 'failed', reverted: true, kept: [] }), a.store)).toMatchObject({ ok: false })
    expect(a.log).toEqual(['mine'])
    const b = house({ plan: was, note: 'Slow start.' }, 'mark')
    b.db.plan!.marks = { a: 10 }
    expect(await applyWithKids(set(op({ ...day, plan: { ...plan, marks: { a: 10, b: 20 } } }), own), rest(b.log), b.store)).toMatchObject({ ok: false, reason: 'failed', reverted: true, kept: [] })
    expect(b.db.plan).toEqual(was)
    expect(b.log.at(-1)).toBe('mine back')
  })

  it('refuses before writing when the day, a deal or the note changed since', async () => {
    const moved = { ...was, blocks: [was.blocks[0], { ...was.blocks[1], start: '17:00' }] }
    const marked = { ...was, marks: { a: 10 as const, b: 20 as const } }
    for (const [start, kid] of [[{ plan: moved }, day], [{ plan: marked }, day], [{ note: 'Other.' }, note], [{ deal: { ...deal, outcome: 'did' as const } }, { kind: 'deal', ...who, deal: { ...deal, worth: 40 }, dealWas: deal }]] as const) {
      const h = house(start)
      expect(await applyWithKids(set(op(kid as KidChange), own), rest(h.log), h.store)).toMatchObject({ ok: false, reason: 'stale' })
      expect(h.log).toEqual([])
    }
  })

  it('never lowers minutes: not on Save, and Undo keeps what was given since', async () => {
    const more = house({ plan: { ...was, marks: { a: 20 } } })
    const r = await applyWithKids(set(op({ ...day, plan: { ...plan, marks: { a: 10 } }, planWas: { ...was, marks: {} } })), rest([]), more.store)
    expect(r.ok).toBe(true)
    expect(more.db.plan!.marks).toEqual({ a: 20 })
    const fresh = house()
    const s = await applyWithKids(set(op({ kind: 'day', ...who, plan: { ...plan, marks: {} } })), rest([]), fresh.store)
    fresh.db.plan!.marks.b = 20
    expect(await (s as { undo: () => Promise<boolean> }).undo()).toBe(false)
    expect(fresh.db.plan!.marks).toEqual({ b: 20 })
  })

  it('makes a deal, says how one went, and takes each back', async () => {
    const h = house()
    const r = await applyWithKids(set(op({ kind: 'deal', ...who, deal })), rest([]), h.store)
    expect(h.db.deal).toEqual(deal)
    await (r as { undo: () => Promise<boolean> }).undo()
    expect(h.db.deal).toBeUndefined()
    const c = house({ deal })
    const s = await applyWithKids(set(op({ kind: 'outcome', ...who, deal, outcome: 'help' })), rest([]), c.store)
    expect(c.db.deal).toMatchObject({ outcome: 'help' })
    await (s as { undo: () => Promise<boolean> }).undo()
    expect(c.db.deal!.outcome).toBeUndefined()
  })

  it('passes everything else straight through', async () => {
    const h = house(), mine = rest(h.log)
    await applyWithKids(set(own), mine, h.store)
    expect(mine).toHaveBeenCalledWith(set(own))
  })
})

describe('what it says', () => {
  it('every word the kid will read', () => {
    expect(kidLines(day)).toEqual(['3:00 Reading: I do Reading. (20 minutes earned)', '6:30 Dinner: I do Dinner. (Was 6:00)'])
    expect(kidLines({ ...day, plan: { ...was, blocks: [was.blocks[0]], tomorrow: 'Zoo' } })).toEqual(['Off the day: Dinner, 6:00', 'The day after: Zoo'])
    expect(kidLines({ kind: 'deal', ...who, deal })).toEqual(['I take turns.', 'I can ask for help.', 'Worth 20 minutes'])
  })
  it('Symphony is handed the waiting kid changes whole, and only while they wait', () => {
    expect(changeCardNote(set(own, op(day)), 'pending').kids).toEqual([day])
    expect(changeCardNote(set(own, op(day)), 'approved')).not.toHaveProperty('kids')
    expect(opScope(op(day))).toBe('kid')
  })
})
