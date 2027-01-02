// What a kid's change says, word for word (Scott, 2027-01-01). The server
// wrote it (symphony-agent/kidChanges.ts); the parent reads exactly this
// before it reaches the kid's tablet. PURE.

import { blockClock, samePart, worthOf, type KidDayBlock, type KidMark } from '@/lib/kids/kidDay'
import type { DealOutcome } from '@/lib/kids/kidDeals'

export interface KidPlan { blocks: KidDayBlock[]; tomorrow: string; earnsFor: string; marks: Record<string, KidMark> }
export interface KidDealWords { id: string; day: string; title: string; promises: string[]; alwaysOk: string; worth: number; earnsFor: string }
export interface KidChange {
  kind: 'day' | 'deal' | 'outcome' | 'note'
  kidId: string
  kidName: string
  owner: string
  day: string
  plan?: KidPlan
  /** What was saved when this was drawn; absent = nothing was. */
  planWas?: KidPlan
  deal?: KidDealWords
  dealWas?: KidDealWords
  outcome?: DealOutcome
  outcomeWas?: DealOutcome
  note?: string
  noteWas?: string
}

export const OUTCOME_WORDS: Record<DealOutcome, string> = { did: 'Did it', help: 'With help', not: 'Not this time' }
export { samePart }
export const sameWords = (a: KidPlan | undefined, b: KidPlan | undefined) => (!a || !b ? a === b
  : a.tomorrow === b.tomorrow && a.earnsFor === b.earnsFor && a.blocks.length === b.blocks.length && b.blocks.every((x) => samePart(a.blocks.find((y) => y.id === x.id), x)))
export const sameDeal = (a: KidDealWords | undefined, b: KidDealWords | undefined) => (!a || !b ? a === b
  : a.day === b.day && a.title === b.title && a.alwaysOk === b.alwaysOk && a.worth === b.worth && a.earnsFor === b.earnsFor && a.promises.join('\n') === b.promises.join('\n'))

export interface KidPartChange { block: KidDayBlock; /** "New", "Was 5:00", "20 minutes earned". */ tag: string; until: string | null }
/** The parts that are new or different, in time order. */
export function partChanges(c: KidChange): KidPartChange[] {
  const plan = c.plan
  if (!plan) return []
  return plan.blocks.flatMap((block, i) => {
    const was = c.planWas?.blocks.find((b) => b.id === block.id), mark = plan.marks[block.id]
    const marked = mark !== undefined && mark !== c.planWas?.marks[block.id] ? (mark === 0 ? 'A hard hour' : `${mark} minutes earned`) : null
    if (samePart(was, block) && !marked) return []
    const words = !was ? 'New' : was.start !== block.start ? `Was ${blockClock(was.start)}` : samePart(was, block) ? null : was.what !== block.what ? `Was ${was.what}` : was.goal !== block.goal ? 'New words' : was.earns !== block.earns ? (block.earns ? 'Can earn minutes now' : 'Earns no minutes now') : worthOf(was) !== worthOf(block) ? `Worth ${worthOf(block)} now` : block.prize ? 'New prize' : 'No prize now'
    return [{ block, tag: [words, marked].filter(Boolean).join(' · '), until: plan.blocks[i + 1]?.start ?? null }]
  })
}

/** What a day's change says besides its parts. */
export function dayLines(c: KidChange): string[] {
  const ids = new Set(c.plan?.blocks.map((b) => b.id))
  const gone = (c.planWas?.blocks ?? []).filter((b) => !ids.has(b.id)).map((b) => `Off the day: ${b.what}, ${blockClock(b.start)}`)
  const next = c.plan && c.plan.tomorrow !== (c.planWas?.tomorrow ?? '') ? [c.plan.tomorrow ? `The day after: ${c.plan.tomorrow}` : 'Nothing about the day after'] : []
  const spend = c.plan && c.plan.earnsFor !== (c.planWas?.earnsFor ?? c.day) ? [c.plan.earnsFor === c.day ? 'Minutes are for the same day' : 'Minutes are for the next day'] : []
  return [...gone, ...next, ...spend]
}
const sentence = (b: KidDayBlock) => `${blockClock(b.start)} ${b.what}${b.goal ? `: ${b.goal}` : ''}${b.earns && b.worth ? ` Worth ${b.worth} minutes.` : ''}${b.earns && b.prize ? ` Also: ${b.prize}` : ''}`

/** Every word of a change, a line each. */
export function kidLines(c: KidChange): string[] {
  if (c.kind === 'day') return [...partChanges(c).map((p) => `${sentence(p.block)} (${p.tag})`), ...dayLines(c)]
  if (c.kind === 'deal' && c.deal) return [...c.deal.promises, c.deal.alwaysOk, `Worth ${c.deal.worth} minutes${c.deal.earnsFor === c.deal.day ? '' : ', for the next day'}`].filter(Boolean)
  if (c.kind === 'outcome' && c.outcome) return [OUTCOME_WORDS[c.outcome]]
  return c.note ? [c.note] : []
}
