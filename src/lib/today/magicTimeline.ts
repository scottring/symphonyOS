// The day as one timeline that redraws while you talk (Scott, 2027-01-01:
// "a magic timeline that transforms in front of the user's eyes"). The
// person's own things in one lane, each kid's day beside it, all on one
// clock. Where each card stands is worked out here. PURE.
//
// The clock stretches: an hour is as tall as what has to be read in it, so a
// five-minute errand is still a card you can tap, and an empty morning is short.

import { blockClock, DAY_CAP, earnedOn, hhmm, minutesFor, sortBlocks, type KidDay, type KidDayBlock, type KidMark } from '@/lib/kids/kidDay'
import { canClose, dealCredits } from '@/lib/kids/kidDeals'
import type { ChangeOp } from '@/lib/canvas/changeCard'
import { kidCards, type LiveKidDay } from './liveKids'
import type { LiveCard, LiveDay } from './liveDay'

const MIN = 60_000
/** Height of an hour with something in it, and of one with nothing. */
const HOUR = 68, EMPTY = 26
const GAP = 6, LABEL = 20

/** A kid's column: the plan as drafted, with what is already marked. */
export interface KidLane {
  kid: LiveKidDay
  plan: KidDay
  cards: LiveCard[]
}
export interface Placed {
  card: LiveCard
  /** -1 across every lane: you do it together. */
  lane: number
  top: number
  height: number
  /** It lasts past the next card's start: how much further down. */
  tail: number
  /** The kid's own part, for marking. */
  part?: { kidId: string; block: KidDayBlock }
  /** Screen time earned so far, on the part where it is used. */
  screen?: { minutes: number; until: string }
}
export interface Timeline {
  cards: Placed[]
  open: { key: string; top: number; height: number; start: Date; end: Date }[]
  times: { at: Date; top: number }[]
  height: number
  /** Where a moment stands; outside the day it stays at the edge. */
  y: (at: Date) => number
  from: Date
  to: Date
}

/** Every kid with a day to show: saved, or only in the draft. */
export function kidLanes(kids: readonly LiveKidDay[], ops: readonly ChangeOp[], ymd: string): KidLane[] {
  return kids.flatMap((kid) => {
    const mine = ops.filter((o) => o.kid?.kind === 'day' && o.kid.kidId === kid.id && o.kid.day === ymd && !o.question)
    const draft = mine[0]?.kid?.plan
    if (!draft && !kid.plan?.blocks.length) return []
    // An hour already marked stays, whatever the draft says: its minutes are kept.
    const ids = new Set(draft?.blocks.map((b) => b.id)), kept = (kid.plan?.blocks ?? []).filter((b) => draft && !ids.has(b.id) && b.id in kid.plan!.marks)
    const plan: KidDay = draft ? { day: ymd, ...draft, blocks: sortBlocks([...draft.blocks, ...kept]), marks: { ...draft.marks, ...kid.plan?.marks } } : kid.plan!
    const cards = [...kidCards(mine, ymd, [kid], true), ...kept.flatMap((b) => kidCards([], ymd, [{ ...kid, plan: { ...plan, blocks: [b] } }], true))].map((c) => ({ ...c, tag: c.tag === kid.name ? undefined : c.tag?.replace(`${kid.name} · `, '') })).sort((a, b) => a.start.getTime() - b.start.getTime())
    return [{ kid, plan, cards }]
  })
}

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim()
/** "Dinner" and "Dinner together" at the same time are one thing. */
const same = (a: LiveCard, b: LiveCard) => {
  if (a.start.getTime() !== b.start.getTime()) return false
  const x = words(a.title), y = words(b.title)
  return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `)
}

/** The part of the day where earned minutes are used. */
export const isScreenTime = (b: KidDayBlock) => !b.earns && !/\bno screens?\b/i.test(b.what) && (/\bscreen time\b/i.test(b.what) || (/\bscreens?\b/i.test(b.what) && /\bearned\b/i.test(b.goal)))

const addMinutes = (start: string, n: number) => {
  const [h, m] = start.split(':').map(Number), t = Math.min(24 * 60 - 1, h * 60 + m + n)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

/** About how tall a card's words are in `width` pixels of text. */
function tall(card: LiveCard, width: number, extra: number): number {
  const lines = (s: string, per: number) => Math.max(1, Math.ceil((s.length * per) / Math.max(60, width)))
  return 18 + lines(card.title, 9.2) * 21 + (card.detail ? lines(card.detail, 7.3) * 19 + 2 : 0) + (card.tag ? lines(card.tag, 7.4) * 24 + 4 : 0) + extra
}

export interface LayoutInput {
  day: LiveDay
  lanes: readonly KidLane[]
  /** Pixels for the lanes together. */
  width: number
  /** Room for a picture on each card. */
  pictures: boolean
  /** Extra height for a card of the person's own (its controls). */
  controls?: (card: LiveCard) => number
}

export function layout({ day, lanes, width, pictures, controls }: LayoutInput): Timeline {
  const own = day.rows.filter((r): r is LiveCard => r.kind === 'card' && !r.kid)
  const laneW = width / (lanes.length + 1)
  const textW = (w: number, small: boolean) => w - 26 - (pictures && !small ? 84 : 0)
  interface Item { placed: Placed; lanes: number[]; need: number }
  const items: Item[] = []
  const shared = new Set<LiveCard>()
  for (const card of own) {
    const withKids = lanes.flatMap((l, i) => { const c = l.cards.find((x) => !shared.has(x) && same(card, x)); return c ? [{ i, c }] : [] })
    // Across the lanes only when everyone is there; otherwise each keeps theirs.
    const all = withKids.length > 0 && withKids.length === lanes.length
    if (all) withKids.forEach((k) => shared.add(k.c))
    const first = all ? lanes[0].plan.blocks.find((b) => `kid-${lanes[0].kid.id}-${b.id}` === withKids[0].c.key) : undefined
    const detail = all && !card.detail.includes(withKids[0].c.detail) ? [card.detail, lanes.length === 1 && withKids[0].c.detail].filter(Boolean).join(' · ') : card.detail
    const c = { ...card, detail, ...(all && !card.tag && withKids[0].c.tag ? { tag: withKids[0].c.tag, tone: withKids[0].c.tone, small: false } : {}), ...(all ? { small: false } : {}) }
    items.push({
      placed: { card: c, lane: all ? -1 : 0, top: 0, height: 0, tail: 0, ...(first && lanes.length === 1 ? { part: { kidId: lanes[0].kid.id, block: first } } : {}) },
      lanes: all ? [0, ...lanes.map((_, i) => i + 1)] : [0], need: Math.max(46, tall(c, textW(all ? width : laneW, c.small) - (first ? 34 : 0), controls?.(c) ?? 0)),
    })
  }
  lanes.forEach((l, i) => {
    for (const card of l.cards) {
      if (shared.has(card)) continue
      const block = l.plan.blocks.find((b) => `kid-${l.kid.id}-${b.id}` === card.key)
      if (!block) continue
      const here = isScreenTime(block) && l.plan.earnsFor === l.plan.day
      const minutes = here ? kidMinutes(l).minutes : 0
      const until = addMinutes(block.start, minutes)
      const c: LiveCard = { ...card, small: false, ...(here ? { detail: minutes ? `${blockClock(block.start)} to ${blockClock(until)}, ${minutes} minutes earned` : 'Opens up as minutes are earned.' } : {}) }
      items.push({
        placed: { card: c, lane: i + 1, top: 0, height: 0, tail: 0, part: { kidId: l.kid.id, block }, ...(here ? { screen: { minutes, until } } : {}) },
        // Each ten minutes earned makes it visibly taller.
        lanes: [i + 1], need: Math.max(46, tall(c, textW(laneW, false) - (block.earns ? 34 : 0), here ? minutes * 0.6 : 0)),
      })
    }
  })
  items.sort((a, b) => a.placed.card.start.getTime() - b.placed.card.start.getTime() || a.placed.lane - b.placed.lane)

  const now = new Date()
  const starts = [...new Set(items.map((i) => i.placed.card.start.getTime()))].sort((a, b) => a - b)
  const ends = items.map((i) => i.placed.card.end.getTime())
  const marks = [...new Set([...starts, ...ends])].sort((a, b) => a - b)
  if (!marks.length) return { cards: [], open: [], times: [], height: 0, y: () => 0, from: now, to: now }

  // How far below a start the next one in the same lane has to be.
  const needs = new Map<number, { from: number; need: number }[]>()
  const ask = (to: number, from: number, need: number) => needs.set(to, [...(needs.get(to) ?? []), { from, need }])
  const offset = new Map<Item, number>()
  const nextIn = new Map<Item, number>()
  let bottom: { from: number; need: number }[] = []
  for (let lane = 0; lane <= lanes.length; lane++) {
    const mine = items.filter((i) => i.lanes.includes(lane))
    const groups = new Map<number, Item[]>()
    for (const i of mine) { const t = i.placed.card.start.getTime(); groups.set(t, [...(groups.get(t) ?? []), i]) }
    const at = [...groups.keys()]
    at.forEach((t, n) => {
      let down = 0
      for (const i of groups.get(t)!) { const o = Math.max(offset.get(i) ?? 0, down); offset.set(i, o); down = o + i.need + GAP }
      const next = at[n + 1]
      if (next !== undefined) { ask(next, t, down); for (const i of groups.get(t)!) nextIn.set(i, Math.min(nextIn.get(i) ?? Infinity, next)) }
      else bottom = [...bottom, { from: t, need: down }]
    })
  }

  const ys = new Map<number, number>([[marks[0], 0]])
  const isStart = new Set(starts)
  let lastLabel = marks[0]
  for (let n = 1; n < marks.length; n++) {
    const a = marks[n - 1], b = marks[n]
    const busy = items.some((i) => i.placed.card.start.getTime() <= a && i.placed.card.end.getTime() >= b)
    let top = ys.get(a)! + ((b - a) / (60 * MIN)) * (busy ? HOUR : EMPTY)
    for (const { from, need } of needs.get(b) ?? []) top = Math.max(top, ys.get(from)! + need)
    if (isStart.has(b)) { top = Math.max(top, ys.get(lastLabel)! + LABEL); lastLabel = b }
    ys.set(b, top)
  }
  const height = Math.max(ys.get(marks.at(-1)!)!, ...bottom.map((x) => ys.get(x.from)! + x.need))
  const y = (d: Date) => {
    const t = d.getTime()
    if (t <= marks[0]) return 0
    const n = marks.findIndex((m) => m >= t)
    if (n < 0) return ys.get(marks.at(-1)!)!
    const a = marks[n - 1], b = marks[n]
    return ys.get(a)! + ((t - a) / (b - a)) * (ys.get(b)! - ys.get(a)!)
  }

  for (const i of items) {
    const { card } = i.placed, start = card.start.getTime()
    const top = ys.get(start)! + offset.get(i)!
    const end = Math.max(ys.get(card.end.getTime())! - GAP, top + i.need)
    const next = nextIn.get(i), below = items.find((x) => x !== i && x.placed.card.start.getTime() === start && offset.get(x)! > offset.get(i)! && x.lanes.some((l) => i.lanes.includes(l)))
    const limit = below ? ys.get(start)! + offset.get(below)! - GAP : next !== undefined ? ys.get(next)! - GAP : Infinity
    i.placed.top = top
    i.placed.height = Math.max(40, Math.min(end, limit) - top)
    i.placed.tail = card.hasEnd ? Math.max(0, end - limit) : 0
  }
  const open = day.rows.flatMap((r) => (r.kind === 'open' ? [{ key: r.key, top: y(r.start), height: y(r.end) - y(r.start) - GAP, start: r.start, end: r.end }] : []))
    // Only where the lane really is free: a card may be drawn taller than its time.
    .flatMap((o) => { const over = items.filter((i) => i.lanes.includes(0) && i.placed.top < o.top + o.height && i.placed.top + i.placed.height > o.top), top = Math.max(o.top, ...over.filter((i) => i.placed.card.start < o.start).map((i) => i.placed.top + i.placed.height + GAP)), end = Math.min(o.top + o.height, ...over.filter((i) => i.placed.card.start >= o.start).map((i) => i.placed.top - GAP)); return end - top >= 28 ? [{ ...o, top, height: end - top }] : [] })
  return { cards: items.map((i) => i.placed), open, times: starts.map((t) => ({ at: new Date(t), top: ys.get(t)! })), height, y, from: new Date(marks[0]), to: new Date(marks.at(-1)!) }
}

/** Screen time so far, for the day this plan's minutes are for. */
export function kidMinutes({ kid, plan }: Pick<KidLane, 'kid' | 'plan'>): { minutes: number; tomorrow: boolean; left: number } {
  const others = (kid.near ?? []).filter((d) => d.day !== plan.day)
  return {
    minutes: minutesFor(plan.earnsFor, [...others, plan], dealCredits(kid.deals ?? [])), tomorrow: plan.earnsFor !== plan.day,
    left: Math.min(DAY_CAP, earnedOn({ ...plan, marks: Object.fromEntries(plan.blocks.map((b) => [b.id, plan.marks[b.id] ?? 20])) as Record<string, KidMark> })),
  }
}

/** The one part to ask about: chosen, else the first finished one nobody has
 *  marked, else the one happening now. Nothing that hasn't begun. */
export function partToMark(plan: KidDay, now: Date, today: string, picked?: string | null): KidDayBlock | null {
  if (plan.day > today) return null
  const clock = plan.day < today ? '24:00' : hhmm(now), blocks = sortBlocks(plan.blocks)
  const begun = blocks.filter((b) => b.earns && b.start <= clock)
  const chosen = begun.find((b) => b.id === picked)
  return chosen ?? begun.find((b) => !(b.id in plan.marks)) ?? null
}
/** Deals of this day nobody has answered for. */
export const dealsToClose = (kid: LiveKidDay, ymd: string, today: string) => (kid.deals ?? []).filter((d) => d.day === ymd && canClose(d, today) && !d.outcome)

/** Did they say it will rain? Only the picture: "rain check" is not weather. */
export function saidRain(said: readonly string[]): boolean {
  for (const s of [...said].reverse()) {
    if (/\b(not|n[’']t|no|stopped|won[’']t) (going to |gonna )?(rain|raining|storm)/i.test(s)) return false
    if (/\b(rain(s|ing|y|ed)?|pouring|thunderstorms?|storm(s|ing|y)?)\b(?! check)/i.test(s)) return true
  }
  return false
}
