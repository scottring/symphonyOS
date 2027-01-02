// A child's path through the day's screen time (Scott, 2027-01-02: "clear to
// Kaleb what he's earned when, and what he's going to earn and why"). Each
// stop is a time, what it is worth, and the reason in the child's own words,
// with the running total, up to the time the minutes are used. PURE.

import { blockClock, DAY_CAP, hhmm, howOf, sortBlocks, worthOf, type KidHow } from '@/lib/kids/kidDay'
import { dealMinutes } from '@/lib/kids/kidDeals'
import { isScreenTime, kidMinutes, type KidLane } from './magicTimeline'

export interface PathStop {
  id: string
  /** 'HH:MM'; a deal has none. */
  at?: string
  what: string
  /** What earns it, in the child's words. */
  why: string
  /** 'wait': it has begun and nobody has said how it went. */
  state: 'earned' | 'fresh' | 'wait' | 'next' | 'later' | 'use'
  got?: number
  worth: number
  /** What else it earns, that isn't screen time; theirs once any of it is earned. */
  prize?: string
  /** Everything earned by the end of this stop. */
  total: number
}
export interface KidPath { stops: PathStop[]; minutes: number; /** The most this day can still come to. */ could: number; tomorrow: boolean; says: string }

/** Why the minutes are theirs, said to the child. */
export const EARNED_WHY: Record<KidHow, string> = { own: 'You did it on your own', help: 'You did it with a little help', hard: 'A hard one. The next one starts fresh' }

export function kidPath(lane: KidLane, now: Date, today: string): KidPath {
  const { kid, plan } = lane, { minutes, tomorrow } = kidMinutes(lane)
  const clock = plan.day < today ? '24:00' : plan.day > today ? '' : hhmm(now)
  const deals = (kid.deals ?? []).filter((d) => d.day === plan.day && d.outcome !== 'not')
  const counts = (d: { earnsFor: string }) => d.earnsFor === plan.earnsFor
  const blocks = sortBlocks(plan.blocks)
  const mine = blocks.reduce((n, b) => n + (b.earns ? plan.marks[b.id] ?? 0 : 0), 0) + deals.filter(counts).reduce((n, d) => n + dealMinutes(d, d.outcome), 0)
  // Saved from the day before: what today starts with.
  let total = Math.max(0, minutes - mine), nextSeen = false
  const stops: PathStop[] = total > 0 ? [{ id: 'before', what: 'From before', why: 'You saved these', state: 'earned', got: total, worth: total, total }] : []
  for (const b of blocks) {
    if (b.earns) {
      const mark = plan.marks[b.id]
      const state = mark !== undefined ? (mark ? 'earned' : 'fresh') : b.start <= clock ? 'wait' : nextSeen ? 'later' : 'next'
      if (state === 'next') nextSeen = true
      total = Math.min(DAY_CAP, total + (mark ?? 0))
      stops.push({ id: b.id, at: b.start, what: b.what, why: mark !== undefined ? EARNED_WHY[howOf(b, mark)] : b.goal, state, ...(mark !== undefined ? { got: mark } : {}), worth: worthOf(b), ...(b.prize && mark !== 0 ? { prize: b.prize } : {}), total })
    } else if (isScreenTime(b)) stops.push({ id: b.id, at: b.start, what: b.what, why: b.goal, state: 'use', worth: 0, total: tomorrow ? 0 : minutes })
  }
  for (const d of deals) {
    const got = d.outcome ? dealMinutes(d, d.outcome) : undefined
    stops.push({ id: d.id, what: d.title, why: d.outcome === 'did' ? EARNED_WHY.own : d.outcome ? EARNED_WHY.help : d.promises.join(' '), state: got === undefined ? 'later' : 'earned', ...(got !== undefined ? { got } : {}), worth: d.worth, total })
  }
  const open = stops.reduce((n, s) => n + (s.got === undefined && s.state !== 'use' && (s.at || counts(deals.find((d) => d.id === s.id)!)) ? s.worth : 0), 0)
  const could = Math.min(DAY_CAP, minutes + open)
  const next = stops.find((s) => s.state === 'next'), use = stops.find((s) => s.state === 'use' && s.at! > clock)
  const says = [
    next ? `Next: ${next.what} at ${blockClock(next.at!)}, up to ${next.worth} minutes.` : '',
    tomorrow ? 'These minutes are for tomorrow.' : use ? `Use them at ${blockClock(use.at!)}.` : '',
  ].filter(Boolean).join(' ')
  return { stops, minutes, could, tomorrow, says }
}
