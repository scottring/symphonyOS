// Where the magic timeline's cards and ribbons go (from Scott's renderings,
// 2027-01-02). Time is elastic: a busy hour stretches to fit what is in it and
// an empty one folds. People who do a thing together run through the same
// card; anyone else's ribbon bends around it. PURE geometry, in pixels.
//
// "Along" is the way time runs (right, or down on a phone); "across" is from
// one person to the next. One set of rules draws both.

import type { Moment } from './magicDay'

const MIN = 60_000
/** From here on the whole family has nothing on: it gets its own words. */
export const OPEN = 90

export interface Tile { key: string; /** Edges along and the middle across. */ a: number; b: number; mid: number; /** Size across. */ size: number; lines: number; off: Record<number, number> }
export interface RibbonInput { moments: readonly Moment[]; people: number; /** The room there is: width of the page. */ width: number; phone: boolean; from: Date; to: Date }
export interface Ribbons {
  tiles: Tile[]
  /** The whole drawing. */
  width: number
  height: number
  lanes: number[]
  paths: string[]
  /** The times worth a mark, and where. */
  ticks: { at: Date; pos: number }[]
  /** Nobody has anything on. */
  open: { from: Date; to: Date; a: number; b: number }[]
  pos: (t: Date) => number
  /** The time at a place along it: what playing the day runs through. */
  timeAt: (p: number) => Date
  start: number
  end: number
}

const extras = (m: Moment) => (m.parts.some((p) => p.block.earns) || m.screen ? 1 : 0) + ((m.card.tag && m.card.tone) || m.card.standsFor ? 1 : 0)
const lineCount = (title: string, per: number, max: number) => {
  let lines = 1, used = 0
  for (const w of title.split(/\s+/)) { if (used && used + 1 + w.length > per) { lines++; used = 0 } used += (used ? 1 : 0) + w.length }
  return Math.min(max, lines)
}

/** A card's own size: as wide as its words need, never cut short of three lines. */
export function tileSize(m: Moment, phone: boolean, width: number): { along: number; across: number; lines: number } {
  const all = m.who.length > 2
  if (phone) {
    const across = Math.round(all ? Math.min(230, width * 0.66) : Math.min(m.small ? 150 : 172, width * 0.46))
    const lines = lineCount(m.title, Math.floor((across - (m.small ? 44 : 58)) / 7.7), 3)
    return { along: Math.max(56, 33 + lines * 18 + extras(m) * 17), across, lines }
  }
  const longest = lineCount(m.title, 13, 9)
  const along = m.small ? (longest > 2 ? 138 : 112) : longest > 2 ? 164 : all ? 144 : 130
  const lines = lineCount(m.title, Math.floor((along - 18) / (m.small ? 7.4 : 8.3)), 3)
  return { along, across: (m.small ? 58 : 68) + lines * 18 + extras(m) * 17, lines }
}

const EDGE = 12

export function ribbons({ moments, people, width, phone, from, to }: RibbonInput): Ribbons {
  const laneGap = phone ? (people > 1 ? (width * 0.8) / (people - 1) : 0) : 84
  const first = phone ? (people > 1 ? width * 0.1 : width / 2) : 74
  const lanes = Array.from({ length: Math.max(1, people) }, (_, i) => first + i * laneGap)
  const crossing = phone ? width : lanes.at(-1)! + 74
  const lead = phone ? 94 : Math.max(172, Math.min(190, width * 0.15)), tail = phone ? 34 : 56

  const sizes = moments.map((m) => tileSize(m, phone, width))
  const mids = moments.map((m, i) => {
    const mean = m.who.reduce((n, w) => n + lanes[w], 0) / m.who.length, half = sizes[i].across / 2 + 6
    return Math.max(half, Math.min(crossing - half, mean))
  })
  const clash = (i: number, j: number) => moments[i].who.some((w) => moments[j].who.includes(w))
    || Math.abs(mids[i] - mids[j]) < (sizes[i].across + sizes[j].across) / 2 + EDGE
  const free = (i: number, j: number) => Math.max(0, (moments[i].start.getTime() - moments[j].end.getTime()) / MIN)
  const quiet = (i: number) => { const before = moments.slice(0, i); return before.length ? Math.max(0, (moments[i].start.getTime() - Math.max(...before.map((m) => m.end.getTime()))) / MIN) : 0 }

  const place = (stretch: number) => {
    const a: number[] = []
    moments.forEach((m, i) => {
      const wait = quiet(i), hours = Math.min(6, wait / 60)
      let at = lead + Math.min(2, Math.max(0, (m.start.getTime() - from.getTime()) / 3_600_000)) * (phone ? 6 : 12)
      for (let j = 0; j < i; j++) {
        const end = a[j] + sizes[j].along
        if (clash(i, j)) at = Math.max(at, end + (phone ? 18 : 28) + (wait >= OPEN ? (phone ? 46 : 20) : 0) + stretch * hours)
        else if (moments[i].start > moments[j].start) at = Math.max(at, a[j] + (free(i, j) > 0 ? sizes[j].along * 0.6 : 26))
        if (wait >= OPEN) at = Math.max(at, end + (phone ? 64 : 40) + stretch * hours)
      }
      a.push(at)
    })
    return a
  }
  const reach = (a: number[]) => Math.max(lead + 60, ...a.map((x, i) => x + sizes[i].along)) + tail
  // Empty time takes up whatever room is left over, and none when there is none.
  let low = 0, high = phone ? 0 : 260
  if (!phone && reach(place(0)) < width) for (let n = 0; n < 18; n++) { const mid = (low + high) / 2; if (reach(place(mid)) <= width) low = mid; else high = mid }
  const starts = place(low)
  const span = phone ? Math.max(360, reach(starts)) : Math.max(width, reach(starts))

  const tiles: Tile[] = moments.map((m, i) => ({
    key: m.key, a: starts[i], b: starts[i] + sizes[i].along, mid: mids[i], size: sizes[i].across, lines: sizes[i].lines,
    off: Object.fromEntries(m.who.map((w, n) => [w, (n - (m.who.length - 1) / 2) * 8])),
  }))

  // The clock, through the cards. Two things at once can't both bend it: the
  // earlier mark wins, so time never runs backwards.
  const marks: { t: number; p: number }[] = []
  const wanted = [
    { t: from.getTime(), p: lead - (phone ? 16 : 26) },
    ...moments.flatMap((m, i) => [{ t: m.start.getTime(), p: starts[i] + 2 }, { t: m.end.getTime(), p: starts[i] + sizes[i].along }]),
    { t: to.getTime(), p: span - 8 },
  ].sort((x, y) => x.t - y.t || x.p - y.p)
  for (const w of wanted) { const last = marks.at(-1); if (!last || (w.t > last.t && w.p > last.p)) marks.push(w) }
  const pos = (d: Date) => {
    const t = d.getTime(), n = marks.findIndex((m) => m.t >= t)
    if (n < 0) return marks.at(-1)!.p
    if (n === 0) return marks[0].p
    const p = marks[n - 1], q = marks[n]
    return p.p + ((t - p.t) / (q.t - p.t)) * (q.p - p.p)
  }

  const timeAt = (p: number) => {
    const n = marks.findIndex((m) => m.p >= p)
    if (n < 0) return new Date(marks.at(-1)!.t)
    if (n === 0) return new Date(marks[0].t)
    const x = marks[n - 1], y = marks[n]
    return new Date(x.t + ((p - x.p) / (y.p - x.p)) * (y.t - x.t))
  }

  const open: Ribbons['open'] = []
  let until = moments.length ? Math.max(moments[0].end.getTime()) : 0, edge = tiles[0]?.b ?? 0
  moments.forEach((m, i) => {
    if (i && m.start.getTime() - until >= OPEN * MIN && tiles[i].a > edge) open.push({ from: new Date(until), to: m.start, a: edge, b: tiles[i].a })
    until = Math.max(until, m.end.getTime()); edge = Math.max(edge, tiles[i].b)
  })

  const ticks: Ribbons['ticks'] = []
  const mark = (at: Date, p: number) => { if (ticks.every((t) => t.at.getTime() !== at.getTime() && Math.abs(t.pos - p) >= (phone ? 30 : 64))) ticks.push({ at, pos: p }) }
  moments.forEach((m, i) => mark(m.start, (tiles[i].a + tiles[i].b) / 2))
  for (const o of open) for (const h of [9, 12, 15, 18]) { const d = new Date(o.from); d.setHours(h, 0, 0, 0); if (d > o.from && d < o.to) mark(d, pos(d)) }
  ticks.sort((x, y) => x.pos - y.pos)

  const end = span - (phone ? 4 : 10)
  const paths = lanes.slice(0, people).map((_, p) => path(p))
  function path(p: number): string {
    const home = lanes[p], sway = (phone ? 3 : 6) * [1, -0.5, -0.9, 0.85][p % 4]
    let u = lead - (phone ? 22 : 52), v = home
    const pt = (x: number, y: number) => (phone ? [y, x] : [x, y]).map((n) => n.toFixed(1)).join(' ')
    let d = `M${pt(u, v)}`
    const bend = (x: number, y: number) => { if (x - u < 0.5) return; const k = (x - u) * 0.47; d += `C${pt(u + k, v)} ${pt(x - k, y)} ${pt(x, y)}`; u = x; v = y }
    const stops = tiles.flatMap((t, i) => {
      if (moments[i].who.includes(p)) return [{ a: t.a, b: t.b, y: t.mid + t.off[p] }]
      const top = t.mid - t.size / 2 - EDGE, bottom = t.mid + t.size / 2 + EDGE
      if (home <= top || home >= bottom) return []
      // Round the nearer side, and never off the page.
      const up = home - top < bottom - home ? top >= 6 : bottom > crossing - 6
      return [{ a: t.a - 4, b: t.b + 4, y: up ? top : bottom }]
    }).sort((x, y) => x.a - y.a)
    const run = phone ? 40 : 86, wave = phone ? 150 : 210
    let n = 0
    // A long quiet stretch still drifts, like water.
    const drift = (to: number) => { while (to - u > wave * 1.5) bend(u + wave, home + sway * (n++ % 2 ? 1 : -0.8)) }
    for (const s of stops) {
      if (s.a - u > run * 1.7) {
        if (v !== home) bend(Math.min(u + run, s.a - run), home + sway * (n++ % 2 ? 1 : -0.6))
        drift(s.a - run)
        bend(s.a - run, home - sway * (n % 2 ? 0.7 : -0.8))
      }
      bend(Math.max(s.a, u + 1), s.y)
      bend(Math.max(s.b, u + 1), s.y)
    }
    const last = moments.length ? tiles.reduce((x, y) => (y.b > x.b ? y : x)) : null
    const together = last && moments[tiles.indexOf(last)].who.length === people && people > 1 && u >= last.b - 1
    if (!together && end - u > run) { bend(u + run, home); drift(end) }
    bend(end, together ? last.mid + last.off[p] * 1.15 : home)
    return d
  }
  return { tiles, width: phone ? width : span, height: phone ? span : crossing, lanes, paths, ticks, open, pos, timeAt, start: lead - (phone ? 16 : 26), end }
}
