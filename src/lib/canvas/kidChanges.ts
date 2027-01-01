// A kid's day on the parent's draft (Scott, 2027-01-01): one Save for both.
// The server works out the exact words (symphony-agent/kidChanges.ts); here
// they are shown, saved and, if anything fails, put back. The kid's part goes
// last: what reaches the tablet should not vanish again because a task
// couldn't be moved. Minutes earned are never lowered, by Save or by Undo.

import { supabase as defaultSupabase } from '@/lib/supabase'
import type { KidMark } from '@/lib/kids/kidDay'
import type { DealOutcome } from '@/lib/kids/kidDeals'
import { markKidHour, readKidDays, saveKidDay } from '@/lib/kids/useKidDay'
import { closeKidDeal, removeKidDeal, saveKidNote } from '@/lib/kids/useKidDeals'
import type { ApplyResult } from './applyChangeSet'
import { isQuestion, type ChangeOp, type ChangeSet } from './changeCard'
import { sameDeal, samePart, sameWords, type KidChange, type KidDealWords, type KidPlan } from './kidWords'

/** Where kids' days are kept. Every call throws when it was refused. */
export interface KidStore {
  day: (c: KidChange) => Promise<KidPlan | undefined>
  saveDay: (c: KidChange, plan: KidPlan) => Promise<void>
  dropDay: (c: KidChange) => Promise<void>
  mark: (c: KidChange, blockId: string, minutes: KidMark | null) => Promise<void>
  deal: (c: KidChange) => Promise<(KidDealWords & { outcome?: DealOutcome }) | undefined>
  addDeal: (c: KidChange, d: KidDealWords) => Promise<void>
  setDeal: (c: KidChange, d: KidDealWords) => Promise<void>
  dropDeal: (c: KidChange) => Promise<void>
  close: (c: KidChange, outcome: DealOutcome | null) => Promise<void>
  note: (c: KidChange) => Promise<string>
  saveNote: (c: KidChange, note: string) => Promise<void>
}

/** Did someone change it since it was drawn? Already as drawn counts as no. */
async function isStale(c: KidChange, store: KidStore): Promise<boolean> {
  if (c.kind === 'day') {
    const now = await store.day(c)
    if (sameWords(now, c.plan)) return false
    if (!sameWords(now, c.planWas)) return true
    // An hour marked since then stays as it was planned.
    return (now?.blocks ?? []).some((b) => b.id in now!.marks && !(b.id in (c.planWas?.marks ?? {})) && !samePart(c.plan!.blocks.find((x) => x.id === b.id), b))
  }
  if (c.kind === 'note') { const now = await store.note(c); return now !== (c.noteWas ?? '') && now !== c.note }
  const now = await store.deal(c)
  if (c.kind === 'outcome') return !now || (now.outcome !== c.outcomeWas && now.outcome !== c.outcome)
  return !(sameDeal(now, c.deal) || (sameDeal(now, c.dealWas) && !now?.outcome))
}

const marksOf = (c: KidChange) => Object.entries(c.plan!.marks).filter(([id, m]) => c.planWas?.marks[id] !== m) as [string, KidMark][]

/** Saves one, and says how to put it back. */
async function write(c: KidChange, store: KidStore, undo: (() => Promise<void>)[]): Promise<void> {
  if (c.kind === 'day') {
    const before = await store.day(c)
    const written: [string, KidMark][] = []
    // Counted before the reply: a lost reply may still have saved it.
    undo.push(async () => {
      const now = await store.day(c)
      const mine = new Map(written)
      const keep = new Set(c.planWas?.blocks.map((b) => b.id))
      // Minutes someone gave since then are the child's: leave the day be.
      if (now && Object.entries(now.marks).some(([id, m]) => !keep.has(id) && mine.get(id) !== m)) throw new Error('marked since')
      if (!before) { if (now) await store.dropDay(c); return }
      await store.saveDay(c, before)
      for (const [id, m] of written) if (now?.marks[id] === m) await store.mark(c, id, before.marks[id] ?? null)
    })
    if (!sameWords(before, c.plan)) await store.saveDay(c, c.plan!)
    for (const [id, m] of marksOf(c)) {
      const had = before?.marks[id]
      if (had !== undefined && had >= m) continue
      written.push([id, m])
      await store.mark(c, id, m)
    }
  } else if (c.kind === 'deal') {
    undo.push(() => (c.dealWas ? store.setDeal(c, c.dealWas) : store.dropDeal(c)))
    if (c.dealWas) await store.setDeal(c, c.deal!)
    else if (!(await store.deal(c))) await store.addDeal(c, c.deal!)
  } else if (c.kind === 'outcome') {
    undo.push(() => store.close(c, c.outcomeWas ?? null))
    await store.close(c, c.outcome!)
  } else {
    undo.push(() => store.saveNote(c, c.noteWas ?? ''))
    await store.saveNote(c, c.note!)
  }
}

/** Everything on the draft, the kids' part last. */
export async function applyWithKids(set: ChangeSet, rest: (set: ChangeSet) => Promise<ApplyResult>, store: KidStore = kidStore()): Promise<ApplyResult> {
  const kids = set.ops.filter((op): op is ChangeOp & { kid: KidChange } => !!op.kid && !isQuestion(op))
  if (!kids.length) return rest(set)
  try {
    for (const op of kids) if (await isStale(op.kid, store)) return { ok: false, reason: 'stale', title: op.title }
  } catch { return { ok: false, reason: 'failed', reverted: true, kept: [] } }
  const others = { ...set, ops: set.ops.filter((op) => !op.kid) }
  const first: ApplyResult = others.ops.some((op) => !isQuestion(op)) ? await rest(others) : { ok: true, ids: [], undo: async () => true }
  if (!first.ok) return first
  const undos: (() => Promise<void>)[] = []
  const putBack = async () => {
    let ok = true
    for (const u of [...undos].reverse()) { try { await u() } catch { ok = false } }
    return ok
  }
  const ids = kids.map((op) => op.key)
  try { for (const op of kids) await write(op.kid, store, undos) } catch {
    const mine = await putBack()
    const rows = await first.undo()
    return { ok: false, reason: 'failed', reverted: mine && rows, kept: [...(mine ? [] : ids), ...(rows ? [] : first.ids)] }
  }
  return { ok: true, ids: [...first.ids, ...ids], undo: async () => { const mine = await putBack(); const rows = await first.undo(); return mine && rows } }
}

const must = async (saved: Promise<boolean>) => { if (!await saved) throw new Error('refused') }

/** The signed-in parent's own login decides what goes in. */
export function kidStore(supabase = defaultSupabase): KidStore {
  const words = (d: KidDealWords) => ({ day: d.day, title: d.title, promises: d.promises, always_ok: d.alwaysOk, worth: d.worth, earns_for: d.earnsFor })
  const clear = (error: { message: string } | null) => { if (error) { console.error('kid change refused:', error.message); throw new Error(error.message) } }
  return {
    day: async (c) => {
      const days = await readKidDays(c.kidId, c.day, 0, supabase)
      if (!days) throw new Error('unread')
      const d = days.find((x) => x.day === c.day)
      return d && { blocks: d.blocks, tomorrow: d.tomorrow, earnsFor: d.earnsFor, marks: d.marks }
    },
    // The marks go one by one, each checked; here they count as already in.
    saveDay: (c, plan) => must(saveKidDay(c.kidId, c.owner, c.day, plan, plan.marks, supabase)),
    dropDay: async (c) => clear((await supabase.from('kid_days').delete().eq('family_member_id', c.kidId).eq('day', c.day)).error),
    mark: (c, id, minutes) => must(markKidHour(c.kidId, c.owner, c.day, id, minutes, supabase)),
    deal: async (c) => {
      const { data, error } = await supabase.from('kid_deals').select('id, day, title, promises, always_ok, worth, earns_for, outcome').eq('id', c.deal!.id).maybeSingle()
      clear(error)
      return data ? { id: data.id, day: data.day, title: data.title, promises: data.promises as string[], alwaysOk: data.always_ok, worth: Number(data.worth), earnsFor: data.earns_for, ...(data.outcome ? { outcome: data.outcome as DealOutcome } : {}) } : undefined
    },
    addDeal: async (c, d) => clear((await supabase.from('kid_deals').insert({ id: d.id, ...words(d), user_id: c.owner, family_member_id: c.kidId })).error),
    setDeal: async (_, d) => clear((await supabase.from('kid_deals').update(words(d)).eq('id', d.id)).error),
    dropDeal: (c) => must(removeKidDeal(c.deal!.id, supabase)),
    close: (c, outcome) => must(closeKidDeal(c.deal!.id, outcome, supabase)),
    note: async (c) => {
      const { data, error } = await supabase.from('kid_day_notes').select('note').eq('family_member_id', c.kidId).eq('day', c.day).maybeSingle()
      clear(error)
      return typeof data?.note === 'string' ? data.note : ''
    },
    saveNote: (c, note) => must(saveKidNote(c.kidId, c.owner, c.day, note, supabase)),
  }
}
