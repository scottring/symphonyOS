// The spoken conversation about a kid's day (Scott, 2027-01-01). Symphony
// draws a day, a deal, how a deal went or a note; all of it waits here as one
// draft until the parent says yes or taps. PURE: today and what's saved come in.

import { addDays, changedBlocks, draftFromTalk, type KidDay, type KidDayDraft, type KidMark } from './kidDay'
import { OUTCOMES, dealFromTalk, type DealDraft, type DealOutcome, type KidDeal } from './kidDeals'

export interface TalkTurn { role: 'user' | 'assistant'; content: string; /** Words for the parent to say to the kid. */ say?: string }
export interface TalkDraft {
  /** By the day's date: today, tomorrow or both. */
  days: Record<string, KidDayDraft>
  deal: DealDraft | null
  outcomes: Record<string, DealOutcome>
  note: string
}
export const NO_DRAFT: TalkDraft = { days: {}, deal: null, outcomes: {}, note: '' }
export const isEmpty = (d: TalkDraft) => Object.keys(d.days).length === 0 && !d.deal && Object.keys(d.outcomes).length === 0 && !d.note

export interface TalkSaved { today: string; days: KidDay[]; deals: KidDeal[] }

const blank = (ymd: string): KidDayDraft => ({ blocks: [], tomorrow: '', earnsFor: ymd, marks: {} })
export function savedDraft(saved: TalkSaved, ymd: string): KidDayDraft | null {
  const d = saved.days.find((x) => x.day === ymd && x.blocks.length > 0)
  return d ? { blocks: d.blocks, tomorrow: d.tomorrow, earnsFor: d.earnsFor, marks: d.marks } : null
}
/** Did anything the kid reads change, rather than only minutes? */
function wordsChanged(a: KidDayDraft, b: KidDayDraft): boolean {
  return a.blocks.length !== b.blocks.length || a.tomorrow !== b.tomorrow || a.earnsFor !== b.earnsFor || changedBlocks({ ...a, marks: {} }, { ...b, marks: {} }).size > 0
}

/** Symphony sends only the parts that change; the rest stay. What it sent comes
 *  first, so that wins if two parts land on the same time. */
function merged(d: Record<string, unknown>, was: KidDayDraft): unknown {
  if (!Array.isArray(d.blocks)) return null
  const sent = d.blocks.map((x) => {
    const b = (x ?? {}) as Record<string, unknown>
    return { ...was.blocks.find((w) => w.id === b.id), ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined && v !== null)) } as Record<string, unknown>
  })
  const out = new Set([...sent.map((b) => b.id), ...(Array.isArray(d.remove) ? d.remove : [])])
  return [...sent, ...was.blocks.filter((b) => !out.has(b.id))]
}

/** One answer from Symphony, checked and added to the draft. `save`: the parent
 *  said yes to it. Never true for a plan or deal first drawn in this answer:
 *  nobody has seen that yet. Null when the answer can't be used. */
export function applyTalk(raw: unknown, before: TalkDraft, saved: TalkSaved): { turn: TalkTurn; draft: TalkDraft; save: boolean } | null {
  const r = (raw ?? {}) as Record<string, unknown>
  const reply = typeof r.reply === 'string' ? r.reply.trim().slice(0, 900) : ''
  if (!reply) return null
  const draft: TalkDraft = { ...before, days: { ...before.days }, outcomes: { ...before.outcomes } }
  let unseen = false

  if (r.day && typeof r.day === 'object') {
    const d = r.day as Record<string, unknown>
    const ymd = d.when === 'tomorrow' ? addDays(saved.today, 1) : saved.today
    const was = before.days[ymd] ?? savedDraft(saved, ymd) ?? blank(ymd)
    const drawn = draftFromTalk({ ...d, reply, blocks: merged(d, was) }, was, ymd)
    if (!drawn) return null
    const words = wordsChanged(was, drawn.draft)
    if (words || Object.keys(drawn.draft.marks).some((id) => drawn.draft.marks[id] !== was.marks[id])) draft.days[ymd] = drawn.draft
    unseen ||= words
  }
  if (r.deal && typeof r.deal === 'object') {
    const d = r.deal as Record<string, unknown>
    const open = saved.deals.find((x) => x.id === d.id && !x.outcome)
    const was: DealDraft | null = before.deal && (!open || before.deal.id === open.id) ? before.deal : open ?? null
    const drawn = dealFromTalk({ ...d, reply }, was, saved.today)
    if (!drawn) return null
    const same = was && JSON.stringify([was.day, was.title, was.promises, was.alwaysOk, was.worth, was.earnsFor]) === JSON.stringify([drawn.draft.day, drawn.draft.title, drawn.draft.promises, drawn.draft.alwaysOk, drawn.draft.worth, drawn.draft.earnsFor])
    if (!same) { draft.deal = drawn.draft; unseen = true }
  }
  if (Array.isArray(r.outcomes)) for (const o of r.outcomes as Record<string, unknown>[]) {
    const outcome = OUTCOMES.find((x) => x === o?.outcome)
    const deal = saved.deals.find((x) => x.id === o?.id && x.day <= saved.today)
    if (deal && outcome) draft.outcomes[deal.id] = outcome
  }
  if (typeof r.note === 'string' && r.note.trim()) draft.note = r.note.trim().slice(0, 500)

  const say = typeof r.say_to_child === 'string' ? r.say_to_child.trim().slice(0, 400) : ''
  return { turn: { role: 'assistant', content: reply, ...(say ? { say } : {}) }, draft, save: r.save === true && !unseen && !isEmpty(draft) }
}

/** The draft as Symphony reads it on the next turn. */
export function draftForModel(d: TalkDraft, today: string): Record<string, unknown> | null {
  if (isEmpty(d)) return null
  return {
    days: Object.entries(d.days).map(([ymd, x]) => ({
      when: ymd === today ? 'today' : 'tomorrow', blocks: x.blocks.map((b) => ({ ...b, minutes: x.marks[b.id] ?? null })),
      day_after: x.tomorrow, minutes_for: x.earnsFor === ymd ? 'same_day' : 'day_after',
    })),
    deal: d.deal && { id: d.deal.id ?? undefined, title: d.deal.title, promises: d.deal.promises, always_ok: d.deal.alwaysOk, worth: d.deal.worth, when: d.deal.day === today ? 'today' : 'tomorrow', minutes_for: d.deal.earnsFor === d.deal.day ? 'same_day' : 'day_after' },
    outcomes: d.outcomes, note: d.note || undefined,
  }
}

/** A note added to what the day already has, within the column's 500. */
export const joinNote = (had: string, more: string) => (had && !had.includes(more) ? `${had} ${more}` : had || more).slice(0, 500)

export interface TalkWrites {
  day: (ymd: string, draft: KidDayDraft, base: Record<string, KidMark>) => Promise<boolean>
  deal: (d: DealDraft) => Promise<boolean>
  outcome: (id: string, o: DealOutcome) => Promise<boolean>
  note: (text: string) => Promise<boolean>
}
/** Saves each part; what didn't go in is handed back, still a draft. */
export async function saveTalk(d: TalkDraft, saved: TalkSaved, w: TalkWrites): Promise<TalkDraft> {
  const left: TalkDraft = { ...NO_DRAFT, days: {}, outcomes: {} }
  const safe = (p: Promise<boolean>) => p.catch(() => false)
  for (const [ymd, x] of Object.entries(d.days)) if (!await safe(w.day(ymd, x, savedDraft(saved, ymd)?.marks ?? {}))) left.days[ymd] = x
  if (d.deal && !await safe(w.deal(d.deal))) left.deal = d.deal
  for (const [id, o] of Object.entries(d.outcomes)) if (!await safe(w.outcome(id, o))) left.outcomes[id] = o
  if (d.note && !await safe(w.note(d.note))) left.note = d.note
  return left
}
