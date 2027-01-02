// The day redraws while you talk. On one clock, a child's goals can unfold
// inside a shared activity or stand in parallel lanes. PURE.
//
// The clock stretches: an hour is as tall as what has to be read in it, so a
// five-minute errand is still a card you can tap, and an empty morning is short.

import { blockClock, DAY_CAP, earnedOn, hhmm, minutesFor, sortBlocks, worthOf, type KidDay, type KidDayBlock, type KidMark } from '@/lib/kids/kidDay'
import { canClose, dealCredits } from '@/lib/kids/kidDeals'
import type { ChangeOp } from '@/lib/canvas/changeCard'
import { getTimeOfDay } from '@/lib/timeUtils'
import { kidCards, type LiveKidDay } from './liveKids'
import type { LiveCard, LiveDay } from './liveDay'

const MIN = 60_000
/** Height of an hour with something in it, and of one with nothing. */
const HOUR = 68, EMPTY = 26
const GAP = 10, LABEL = 26

/** A kid's column: the plan as drafted, with what is already marked. */
export interface KidLane {
  kid: LiveKidDay
  plan: KidDay
  cards: LiveCard[]
}
export interface Placed {
  card: LiveCard
  /** First participant (0 is the parent's own) and number of participants.
   * Only the parallel view requires participants to be adjacent. */
  lane: number
  span: number
  top: number
  height: number
  /** Duration remaining below the compact card in the side-by-side view. */
  tail: number
  /** Each kid's own part, for marking: what they do together is one card, and
   *  how it went is still asked of each. */
  parts: { kidId: string; name: string; block: KidDayBlock; card: LiveCard; mark?: KidMark; tomorrow: boolean }[]
  /** Screen time earned so far, on the part where it is used. */
  screen?: { minutes: number; until: string }
}
export interface Timeline {
  cards: Placed[]
  periods: { title: 'Morning' | 'Afternoon' | 'Evening'; top: number }[]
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
    const marks = { ...kid.plan?.marks }
    // Only marks changed by the conversation are pending. A tap made while
    // the draft is open wins over a stale copy of the saved mark.
    for (const [id, m] of Object.entries(draft?.marks ?? {})) {
      if (m !== mine[0]?.kid?.planWas?.marks[id] && (marks[id] ?? -1) < m) marks[id] = m
    }
    const plan: KidDay = draft ? { day: ymd, ...draft, blocks: sortBlocks([...draft.blocks, ...kept]), marks } : kid.plan!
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

/** A child's block can sit inside a longer event, even if another child has
 * no part in it. Prefer a matching activity, then an explicit participant,
 * then a family time window. Never attach a reward on coincidence alone. */
function eventFor(own: LiveCard[], kidId: string, part: LiveCard, block: KidDayBlock) {
  if (isScreenTime(block)) return
  let best: LiveCard | undefined, rank = 0
  for (const event of own) {
    if (event.start >= part.end || part.start >= event.end) continue
    const start = event.start.getTime() === part.start.getTime()
    if (!event.hasEnd && !start) continue
    const title = words(event.title)
    const matches = same(event, part) || title.replace(/^family /, '') === words(part.title).replace(/^family /, '')
    // An unrelated hour that merely crosses the beginning or end stays on
    // its own. A matched activity keeps its own full window in the overlay.
    const inside = event.hasEnd && part.start >= event.start && (!part.hasEnd || part.end <= event.end)
    const priority = matches ? (start ? 4 : 3)
      : !inside || !block.earns ? 0
      : event.people?.includes(kidId) ? 2 : /\bfamily\b/.test(title) ? 1 : 0
    if (priority > rank) { best = event; rank = priority }
  }
  return best
}

/** The part of the day where earned minutes are used. */
export const isScreenTime = (b: KidDayBlock) => !b.earns && !/\bno screens?\b/i.test(b.what) && (/\bscreen time\b|^screens?\b(?! (off|away|done|down))/i.test(b.what) || (/\bscreens?\b/i.test(b.what) && /\bearned\b/i.test(b.goal)))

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
  /** One chronological list instead of parallel lanes. */
  stacked?: boolean
  /** Natural heights after text wraps, including pictures and actions. */
  heights?: ReadonlyMap<string, number>
}

interface Item { placed: Placed; lanes: number[]; need: number }

/** Both views use the same clock for playback, including between starts. */
function clockAt(marks: number[], ys: Map<number, number>) {
  return (d: Date) => {
    const t = d.getTime()
    if (t <= marks[0]) return ys.get(marks[0])!
    const n = marks.findIndex((m) => m >= t)
    if (n < 0) return ys.get(marks.at(-1)!)!
    const a = marks[n - 1], b = marks[n]
    return ys.get(a)! + ((t - a) / (b - a)) * (ys.get(b)! - ys.get(a)!)
  }
}

/** Every activity takes just the space its contents need. Keep the logical
 * lanes for shared cards, playback and marking, even when they are stacked. */
function stack(day: LiveDay, items: Item[], from: Date, to: Date, heights?: ReadonlyMap<string, number>): Timeline {
  const periods: Timeline['periods'] = [], times: Timeline['times'] = [], open: Timeline['open'] = []
  const ys = new Map<number, number>()
  let height = 0
  const titles = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' } as const
  const rows = [
    ...items.map(({ placed, need }) => ({ start: placed.card.start, placed, need })),
    ...day.rows.filter((row) => row.kind === 'open'),
  ].sort((a, b) => a.start.getTime() - b.start.getTime())
  for (const row of rows) {
    const title = titles[getTimeOfDay(row.start)]
    if (periods.at(-1)?.title !== title) {
      if (height) height += 12
      periods.push({ title, top: height })
      height += 48
    }
    const t = row.start.getTime()
    if (!ys.has(t)) ys.set(t, height)
    if ('placed' in row) {
      if (times.at(-1)?.at.getTime() !== t) times.push({ at: row.start, top: height })
      row.placed.top = height
      row.placed.height = row.need
      height += row.need
    } else {
      const need = heights?.get(row.key) ?? 44
      open.push({ ...row, top: height, height: need })
      height += need
    }
  }
  ys.set(to.getTime(), height)
  return { cards: items.map((i) => i.placed), periods, times, open, height, from, to, y: clockAt([...ys.keys()], ys) }
}

export function layout({ day, lanes, width, pictures, controls, stacked, heights }: LayoutInput): Timeline {
  const own = day.rows.filter((r): r is LiveCard => r.kind === 'card' && !r.kid)
  const laneW = stacked ? width : width / (lanes.length + 1)
  const textW = (w: number, small: boolean) => w - 26 - (pictures && !small ? 84 : 0)
  const items: Item[] = []
  // What is done together is one card across the lanes of those who do it
  // (Scott, 2027-01-01: "duplicate shared events"). Lanes side by side only;
  // someone further along keeps their own.
  const taken = new Set<LiveCard>()
  const blockOf = (l: KidLane, c: LiveCard) => l.plan.blocks.find((b) => `kid-${l.kid.id}-${b.id}` === c.key)
  const together = (card: LiveCard, from: number) => {
    const found: { l: KidLane; c: LiveCard }[] = []
    for (const l of lanes.slice(from)) {
      const c = l.cards.find((x) => !taken.has(x) && same(card, x) && !isOwnScreen(l, x))
      if (!c) {
        if (stacked) continue
        break
      }
      taken.add(c); found.push({ l, c })
    }
    return found
  }
  const isOwnScreen = (l: KidLane, c: LiveCard) => { const b = blockOf(l, c); return !!b && isScreenTime(b) && l.plan.earnsFor === l.plan.day }
  /** One line when they match, each kid's own under their name when not. */
  const said = (who: { l: KidLane; c: LiveCard }[], of: (c: LiveCard) => string | undefined, between: string) =>
    who.every(({ c }) => of(c) === of(who[0].c)) ? of(who[0].c) : who.flatMap(({ l, c }) => (of(c) ? [`${l.kid.name}: ${of(c)}`] : [])).join(between)
  const partsOf = (who: { l: KidLane; c: LiveCard }[]) => who.flatMap(({ l, c }) => {
    const block = blockOf(l, c)
    return block ? [{ kidId: l.kid.id, name: l.kid.name, block, card: c, mark: l.plan.marks[block.id], tomorrow: l.plan.earnsFor !== l.plan.day }] : []
  })
  const bricks = (parts: Placed['parts']) => { const n = parts.filter((x) => x.block.earns).length; return n > 1 ? 24 + n * 38 : n * 34 }
  const put = (card: LiveCard, lane: number, span: number, parts: Placed['parts'], extra: number, screen?: Placed['screen']) => items.push({
    placed: { card, lane, span, top: 0, height: 0, tail: 0, parts, ...(screen ? { screen } : {}) },
    lanes: Array.from({ length: span }, (_, n) => lane + n),
    need: heights?.get(card.key) ?? Math.max(46, tall(card, textW(laneW * (stacked ? 1 : span), card.small) - bricks(parts), extra)),
  })
  const overlays = new Map<LiveCard, { l: KidLane; c: LiveCard }[]>()
  if (stacked) for (const l of lanes) for (const c of l.cards) {
    const block = blockOf(l, c)
    const event = block && eventFor(own, l.kid.id, c, block)
    if (!event) continue
    taken.add(c)
    overlays.set(event, [...(overlays.get(event) ?? []), { l, c }])
  }
  for (const card of own) {
    const who = stacked ? overlays.get(card) ?? [] : together(card, 0), extra = controls?.(card) ?? 0
    if (!who.length) { put(card, 0, 1, [], extra); continue }
    if (stacked) {
      const parts = partsOf(who).sort((a, b) => a.card.start.getTime() - b.card.start.getTime())
      put({ ...card, small: false, tone: card.tone ?? who.find(({ c }) => c.tone)?.c.tone }, 0, 1 + new Set(parts.map((p) => p.kidId)).size, parts, extra)
      continue
    }
    const goal = said(who, (c) => c.detail, ' ') ?? '', tag = card.tag ?? said(who, (c) => c.tag, ', ')
    put({ ...card, small: false, detail: [card.detail, !card.detail.includes(goal) && goal].filter(Boolean).join(' · '), ...(tag ? { tag, tone: card.tone ?? who.find(({ c }) => c.tone)?.c.tone } : {}) }, 0, 1 + who.length, partsOf(who), extra)
  }
  lanes.forEach((l, i) => {
    for (const card of l.cards) {
      const block = blockOf(l, card)
      if (taken.has(card) || !block) continue
      if (isOwnScreen(l, card)) {
        const { minutes } = kidMinutes(l), until = addMinutes(block.start, minutes)
        // Each ten minutes earned makes it visibly taller.
        put({ ...card, small: false, detail: minutes ? `${blockClock(block.start)} to ${blockClock(until)}, ${minutes} minutes earned` : 'Opens up as minutes are earned.' }, i + 1, 1, partsOf([{ l, c: card }]), minutes * 0.6, { minutes, until })
        continue
      }
      taken.add(card)
      const who = [{ l, c: card }, ...together(card, i + 1)], tag = said(who, (c) => c.tag, ', ')
      put({ ...card, small: false, detail: said(who, (c) => c.detail, ' ') ?? '', tag, tone: who.find(({ c }) => c.tone)?.c.tone, hasEnd: who.every(({ c }) => c.hasEnd), end: new Date(Math.max(...who.map(({ c }) => c.end.getTime()))) }, i + 1, who.length, partsOf(who), 0)
    }
  })
  items.sort((a, b) => a.placed.card.start.getTime() - b.placed.card.start.getTime() || b.placed.span - a.placed.span || a.placed.lane - b.placed.lane)

  const now = new Date()
  const starts = [...new Set(items.map((i) => i.placed.card.start.getTime()))].sort((a, b) => a - b)
  const ends = items.map((i) => i.placed.card.end.getTime())
  const marks = [...new Set([...starts, ...ends])].sort((a, b) => a - b)
  if (!marks.length) return { cards: [], periods: [], open: [], times: [], height: 0, y: () => 0, from: now, to: now }
  if (stacked) return stack(day, items, new Date(marks[0]), new Date(marks.at(-1)!), heights)

  // How far below a start the next one in the same lane has to be.
  const needs = new Map<number, { from: number; need: number }[]>()
  const ask = (to: number, from: number, need: number) => needs.set(to, [...(needs.get(to) ?? []), { from, need }])
  const offset = new Map<Item, number>()
  let bottom: { from: number; need: number }[] = []
  // Things starting together in a lane stand under each other.
  const down = new Map<string, number>()
  for (const i of items) {
    const t = i.placed.card.start.getTime(), o = Math.max(0, ...i.lanes.map((l) => down.get(`${t}|${l}`) ?? 0))
    offset.set(i, o)
    for (const l of i.lanes) down.set(`${t}|${l}`, o + i.need + GAP)
  }
  for (let lane = 0; lane <= lanes.length; lane++) {
    const mine = items.filter((i) => i.lanes.includes(lane)), at = [...new Set(mine.map((i) => i.placed.card.start.getTime()))]
    at.forEach((t, n) => {
      const next = at[n + 1], need = down.get(`${t}|${lane}`)!
      if (next === undefined) { bottom = [...bottom, { from: t, need }]; return }
      ask(next, t, need)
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
  const y = clockAt(marks, ys)

  for (const i of items) {
    const { card } = i.placed, start = card.start.getTime()
    const top = ys.get(start)! + offset.get(i)!
    const end = Math.max(ys.get(card.end.getTime())! - GAP, top + i.need)
    i.placed.top = top
    i.placed.height = i.need
    i.placed.tail = card.hasEnd ? Math.max(0, end - top - i.need) : 0
  }
  const open = day.rows.flatMap((r) => (r.kind === 'open' ? [{ key: r.key, top: y(r.start), height: y(r.end) - y(r.start) - GAP, start: r.start, end: r.end }] : []))
    // Only where the lane really is free: a card may be drawn taller than its time.
    .flatMap((o) => { const over = items.filter((i) => i.lanes.includes(0) && i.placed.top < o.top + o.height && i.placed.top + i.placed.height > o.top), top = Math.max(o.top, ...over.filter((i) => i.placed.card.start < o.start).map((i) => i.placed.top + i.placed.height + GAP)), end = Math.min(o.top + o.height, ...over.filter((i) => i.placed.card.start >= o.start).map((i) => i.placed.top - GAP)); return end - top >= 28 ? [{ ...o, top, height: end - top }] : [] })
  return { cards: items.map((i) => i.placed), periods: [], open, times: starts.map((t) => ({ at: new Date(t), top: ys.get(t)! })), height, y, from: new Date(marks[0]), to: new Date(marks.at(-1)!) }
}

/** Screen time so far, for the day this plan's minutes are for. */
export function kidMinutes({ kid, plan }: Pick<KidLane, 'kid' | 'plan'>): { minutes: number; tomorrow: boolean; left: number } {
  const others = (kid.near ?? []).filter((d) => d.day !== plan.day)
  return {
    minutes: minutesFor(plan.earnsFor, [...others, plan], dealCredits(kid.deals ?? [])), tomorrow: plan.earnsFor !== plan.day,
    left: Math.min(DAY_CAP, earnedOn({ ...plan, marks: Object.fromEntries(plan.blocks.map((b) => [b.id, plan.marks[b.id] ?? worthOf(b)])) as Record<string, KidMark> })),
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
