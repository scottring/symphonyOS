// Deals with a kid (Scott, 2027-01-01): one agreement for one situation, such
// as staying up late. The kid does a few things, some things are always OK,
// and it is worth minutes of screen time. The kid agrees on their tablet; a
// grown-up says how it went: did it (all of it), with help (half), not this
// time (nothing, and nothing taken away). Kept in kid_deals.
// PURE: today comes in.

import { addDays, earnedOn, howOf, worthOf, type KidDay, type KidHow } from './kidDay'

export const WORTHS = [20, 40, 60] as const
export type DealOutcome = 'did' | 'help' | 'not'
export const OUTCOMES: DealOutcome[] = ['did', 'help', 'not']
export const OUTCOME_NAMES: Record<DealOutcome, string> = { did: 'Did it', help: 'With help', not: 'Not this time' }
export const MAX_PROMISES = 5

export interface DealWords {
  day: string
  title: string
  /** What the kid does, in their words. */
  promises: string[]
  /** What never breaks the deal, such as coming to get a grown-up. */
  alwaysOk: string
  worth: number
  /** The day the minutes are for: `day` or the one after. */
  earnsFor: string
}
export interface KidDeal extends DealWords {
  id: string
  agreed: boolean
  outcome: DealOutcome | null
  /** Passed back when agreeing, so it is to these words. */
  wordsAt: string
}
/** `id` null: a new one. */
export interface DealDraft extends DealWords { id: string | null }

export function dealMinutes(d: Pick<KidDeal, 'worth'>, outcome: DealOutcome | null): number {
  return outcome === 'did' ? d.worth : outcome === 'help' ? d.worth / 2 : 0
}
/** What the closed deals add to screen time, for minutesFor. */
export const dealCredits = (deals: KidDeal[]) => deals.map((d) => ({ earnsFor: d.earnsFor, minutes: dealMinutes(d, d.outcome) }))

/** Ready to say how it went: its day has come. */
export const canClose = (d: KidDeal, today: string) => d.day <= today
/** From an earlier day and nobody has said how it went. */
export const isOverdue = (d: KidDeal, today: string) => d.day < today && !d.outcome

/** On the kid's tablet: open ones from yesterday through tomorrow, and a kept
 *  one through the next day. One that wasn't kept is gone: a fresh start. */
export function tabletDeals(deals: KidDeal[], today: string): KidDeal[] {
  const from = addDays(today, -1), to = addDays(today, 1)
  return deals.filter((d) => d.day >= from && d.day <= to && d.outcome !== 'not').sort((a, b) => a.day.localeCompare(b.day))
}

const NIGHT_OK = 'I can always come get a grown-up if I’m sick, my alarm goes off, or I’m still scared after I try my plan.'
const DAY_OK = 'I can say “I need a minute” or ask for help any time.'
interface Shape { title: string; hint: string; promises: string[]; alwaysOk: string; next: boolean }
export const DEAL_SHAPES: Shape[] = [
  { title: 'Staying up late', hint: 'A limit on screens, then bed.', promises: ['I use up to 30 minutes of screens.', 'After that, I stay in my bed until morning.'], alwaysOk: NIGHT_OK, next: true },
  { title: 'All night in my own bed', hint: 'They try their own plan first.', promises: ['If I wake up, I try my own plan first.', 'I stay in my bed until morning.'], alwaysOk: NIGHT_OK, next: true },
  { title: 'Going out', hint: 'An errand, a restaurant, a visit.', promises: ['I stay close and use my regular voice.', 'When it’s time to go, I finish and come.'], alwaysOk: DAY_OK, next: false },
  { title: 'Friends over', hint: 'Taking turns, and ending screens well.', promises: ['I take turns.', 'When screens are over, I find something else to do.'], alwaysOk: DAY_OK, next: false },
]
export const fromShape = (s: Shape, today: string): DealDraft => ({ id: null, day: today, title: s.title, promises: [...s.promises], alwaysOk: s.alwaysOk, worth: 20, earnsFor: s.next ? addDays(today, 1) : today })
export const blankDeal = (today: string): DealDraft => ({ id: null, day: today, title: '', promises: [''], alwaysOk: DAY_OK, worth: 20, earnsFor: today })
/** An earlier deal again, for today. */
export const again = (d: KidDeal, today: string): DealDraft => ({ id: null, day: today, title: d.title, promises: [...d.promises], alwaysOk: d.alwaysOk, worth: d.worth, earnsFor: d.earnsFor === d.day ? today : addDays(today, 1) })

/** Earlier deals worth offering again: the newest of each name. */
export function reusable(deals: KidDeal[], limit = 4): KidDeal[] {
  const seen = new Set<string>()
  return [...deals].sort((a, b) => b.day.localeCompare(a.day)).filter((d) => {
    const k = d.title.toLowerCase()
    return !!d.outcome && !seen.has(k) && !!seen.add(k)
  }).slice(0, limit)
}

export const tidyDeal = (d: DealDraft): DealDraft => ({ ...d, title: d.title.trim().slice(0, 80), promises: d.promises.map((p) => p.trim().slice(0, 140)).filter(Boolean).slice(0, MAX_PROMISES), alwaysOk: d.alwaysOk.trim().slice(0, 240) })
export function dealProblem(d: DealDraft): string | null {
  const t = tidyDeal(d)
  if (!t.title) return 'Give the deal a name.'
  if (t.promises.length === 0) return 'Say at least one thing they will do.'
  return null
}

const YMD = /^\d{4}-\d{2}-\d{2}$/
/** Rows from the server, read defensively. */
export function readDeals(raw: unknown[]): KidDeal[] {
  return raw.flatMap((x) => {
    const r = (x ?? {}) as Record<string, unknown>
    if (typeof r.id !== 'string' || typeof r.title !== 'string' || !YMD.test(String(r.day)) || !Array.isArray(r.promises)) return []
    return [{
      id: r.id, day: String(r.day), title: r.title, promises: r.promises.filter((p): p is string => typeof p === 'string'), alwaysOk: typeof r.always_ok === 'string' ? r.always_ok : '',
      worth: Number(r.worth) || 20, earnsFor: String(r.earns_for), agreed: !!r.agreed_at, outcome: OUTCOMES.find((o) => o === r.outcome) ?? null, wordsAt: String(r.words_at ?? ''),
    }]
  })
}

/** The deal Symphony drew from what was said, checked. Null: can't be used. */
export function dealFromTalk(raw: unknown, before: DealDraft | null, today: string): { reply: string; draft: DealDraft } | null {
  const r = (raw ?? {}) as Record<string, unknown>
  if (typeof r.reply !== 'string' || !r.reply.trim() || !Array.isArray(r.promises) || typeof r.title !== 'string') return null
  const day = r.when === 'tomorrow' ? addDays(today, 1) : r.when === 'today' ? today : before?.day ?? today
  const draft = tidyDeal({
    id: before?.id ?? null, day, title: r.title, promises: r.promises.filter((p): p is string => typeof p === 'string'),
    alwaysOk: typeof r.always_ok === 'string' ? r.always_ok : before?.alwaysOk ?? DAY_OK,
    worth: WORTHS.find((w) => w === r.worth) ?? before?.worth ?? 20,
    earnsFor: r.minutes_for === 'day_after' ? addDays(day, 1) : day,
  })
  return dealProblem(draft) ? null : { reply: r.reply.trim().slice(0, 600), draft }
}

export interface HistoryDay {
  day: string
  /** Hours marked on a planned day, and the minutes they came to. */
  hours: { own: number; reminded: number; hard: number; minutes: number } | null
  deals: KidDeal[]
  note: string
}

/** Every day with something to remember, newest first, through today. */
export function historyOf(days: KidDay[], deals: KidDeal[], notes: Record<string, string>, today: string): HistoryDay[] {
  const out = new Map<string, HistoryDay>()
  const on = (day: string) => out.get(day) ?? out.set(day, { day, hours: null, deals: [], note: '' }).get(day)!
  for (const d of days) {
    const marks = d.blocks.flatMap((b): KidHow[] => (b.earns && b.id in d.marks ? [howOf(b, d.marks[b.id])] : []))
    if (marks.length === 0) continue
    const n = (m: KidHow) => marks.filter((x) => x === m).length
    on(d.day).hours = { own: n('own'), reminded: n('help'), hard: n('hard'), minutes: earnedOn(d) }
  }
  for (const d of deals) if (d.outcome) on(d.day).deals.push(d)
  for (const [day, note] of Object.entries(notes)) if (note) on(day).note = note
  return [...out.values()].filter((d) => d.day <= today).sort((a, b) => b.day.localeCompare(a.day))
}

/** How often before a part of the day or a deal is called easy or hard. */
const ENOUGH = 3
/** What usually goes well and what is usually harder, by name. Says nothing
 *  until something has happened three times. */
export function patternsOf(days: KidDay[], deals: KidDeal[]): { well: string[]; hard: string[] } {
  const seen = new Map<string, { name: string; n: number; score: number }>()
  const add = (name: string, score: number) => {
    const k = name.trim().toLowerCase()
    const s = seen.get(k) ?? { name: name.trim(), n: 0, score: 0 }
    seen.set(k, { ...s, n: s.n + 1, score: s.score + score })
  }
  for (const d of days) for (const b of d.blocks) if (b.earns && b.id in d.marks) add(b.what, Math.min(1, d.marks[b.id] / worthOf(b)))
  for (const d of deals) if (d.outcome) add(d.title, dealMinutes(d, d.outcome) / d.worth)
  const known = [...seen.values()].filter((s) => s.n >= ENOUGH).map((s) => ({ name: s.name, avg: s.score / s.n })).sort((a, b) => b.avg - a.avg)
  return { well: known.filter((s) => s.avg >= 0.75).map((s) => s.name).slice(0, 4), hard: known.filter((s) => s.avg < 0.5).map((s) => s.name).reverse().slice(0, 4) }
}
