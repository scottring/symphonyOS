// "Family walk" on a Saturday that already has "Family outing: walk, bike ride
// or hike" is that Saturday's outing, not a second one (Scott, 2027-01-02).
// The new thing stands for the routine, one card for both. They can say
// "Keep both", or that two it couldn't tell are the same; either is remembered.
import type { Hidden } from './timelineHidden'

const DULL = new Set('the and with for our your my his her their this that time day morning afternoon evening tonight today weekly daily from into some then'.split(' '))
/** Something to get done about a thing isn't the thing: "Buy snacks for dinner". */
const ERRAND = /^(buy|call|text|email|ask|tell|book|order|plan|prep|prepare|pack|pay|find|get|pick|drop|send|check|cancel|move|confirm|make|print|sign|return|clean|set)\b/i
const root = (w: string) => w.replace(/(?<=\p{L}{3})(?:ing|es|s)$/u, '').replace(/e$/, '')
const words = (s: string) => new Set(s.toLowerCase().replace(/[’']s\b/g, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !DULL.has(w)).map(root))

/** Everything the shorter name says, the longer one says too. Two words in
 *  common reach further through the day than one. */
export function sameThing(routine: { title: string; start: Date }, other: { title: string; start: Date }): boolean {
  if (ERRAND.test(routine.title.trim()) !== ERRAND.test(other.title.trim())) return false
  const a = words(routine.title), b = words(other.title), [few, many] = a.size <= b.size ? [a, b] : [b, a]
  if (!few.size || ![...few].every((w) => many.has(w))) return false
  return Math.abs(routine.start.getTime() - other.start.getTime()) <= (few.size > 1 ? 180 : 90) * 60_000
}

const KINDS = ['apart', 'same'] as const
export type PairKind = (typeof KINDS)[number]
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 200)
/** Kept beside what they hid, for every day: once told, it knows. */
export const pairOf = (kind: PairKind, routineId: string, title: string): Hidden => ({ item: `${kind}:${routineId}:${plain(title)}`, day: null })
export function saidOf(all: readonly Hidden[], routineId: string, title: string): PairKind | undefined {
  return KINDS.find((k) => { const p = pairOf(k, routineId, title); return all.some((h) => h.item === p.item) })
}
