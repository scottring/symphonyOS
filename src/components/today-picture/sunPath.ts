/**
 * The day drawn as the sun's path across the sky (illustrated Today, Scott
 * approved 2026-12-04, mockup BgVT67cSgVj5yNyr8A9RPc). A time of day maps to
 * a point on one quadratic arc: dawn at the left horizon, evening at the
 * right. Positions are fractions of the drawing (0–1), so the arc scales
 * with the page.
 */

/** The arc's span: 6 AM at the left horizon, 10 PM at the right. */
export const PATH_START_MIN = 6 * 60
export const PATH_END_MIN = 22 * 60

/** The arc's three points, as fractions of the drawing's box. */
const P0 = { x: 0.02, y: 0.92 }
const P1 = { x: 0.5, y: -0.22 }
const P2 = { x: 0.98, y: 0.92 }

/** How far along the day a time sits, clamped to the arc (0 at 6 AM, 1 at 10 PM). */
export function dayFraction(at: Date): number {
  const minutes = at.getHours() * 60 + at.getMinutes()
  const t = (minutes - PATH_START_MIN) / (PATH_END_MIN - PATH_START_MIN)
  return Math.min(1, Math.max(0, t))
}

/** The point on the arc for a fraction of the day. */
export function pointAt(t: number): { x: number; y: number } {
  const a = (1 - t) * (1 - t)
  const b = 2 * (1 - t) * t
  const c = t * t
  return { x: a * P0.x + b * P1.x + c * P2.x, y: a * P0.y + b * P1.y + c * P2.y }
}

/** The arc as an SVG path in a box `w` wide and `h` tall. */
export function arcPath(w: number, h: number): string {
  return `M${P0.x * w} ${P0.y * h} Q${P1.x * w} ${P1.y * h} ${P2.x * w} ${P2.y * h}`
}

export interface PathStop<T> {
  item: T
  t: number
  x: number
  y: number
  /** Its label sits above the stop instead of below, when the stop before is too close. */
  labelAbove: boolean
}

/** Stops along the arc, in time order. Stops crowd in the evening, so each
 *  keeps at least `minSep` of the arc from the one before (the picture
 *  stretches the time a little; the cards below keep the real times). When
 *  the run would pass the right horizon it is pulled back from there. Stops
 *  still within `minGap` alternate their labels above and below. */
export function placeStops<T>(items: readonly { item: T; at: Date }[], minSep = 0.11, minGap = 0.14): PathStop<T>[] {
  const sorted = [...items].sort((a, b) => a.at.getTime() - b.at.getTime())
  const ts = sorted.map(({ at }) => dayFraction(at))
  for (let i = 1; i < ts.length; i++) ts[i] = Math.max(ts[i], ts[i - 1] + minSep)
  const over = (ts.at(-1) ?? 0) - 1
  if (over > 0) {
    ts[ts.length - 1] = 1
    for (let i = ts.length - 2; i >= 0; i--) ts[i] = Math.min(ts[i], ts[i + 1] - minSep)
    for (let i = 0; i < ts.length; i++) ts[i] = Math.max(0, ts[i])
  }
  const out: PathStop<T>[] = []
  sorted.forEach(({ item }, i) => {
    const t = ts[i]
    const prev = out.at(-1)
    const close = !!prev && t - prev.t < minGap
    const { x, y } = pointAt(t)
    out.push({ item, t, x, y, labelAbove: close ? !prev!.labelAbove : false })
  })
  return out
}

/** Where now sits among stops that were spread apart: always between the one
 *  before and the one after, and clear of both discs. Its plain place on the
 *  clock would put 2:14 beside a 3:30 stop on a crowded afternoon. */
export function nowAmong<T>(stops: readonly PathStop<T>[], startOf: (item: T) => Date, now: Date, clear = 0.05): number {
  const t = dayFraction(now)
  const times = stops.map((s) => dayFraction(startOf(s.item)))
  const next = times.findIndex((f) => f > t)
  const i = next === -1 ? stops.length : next
  const from = i > 0 ? { f: times[i - 1], t: stops[i - 1].t } : null
  const to = i < stops.length ? { f: times[i], t: stops[i].t } : null
  if (!from && !to) return t
  const a = from ?? { f: 0, t: 0 }
  const b = to ?? { f: 1, t: 1 }
  const raw = b.f > a.f ? a.t + ((t - a.f) / (b.f - a.f)) * (b.t - a.t) : b.t
  const lo = from ? a.t + clear : 0
  const hi = to ? b.t - clear : 1
  const placed = lo > hi ? (from && to ? (lo + hi) / 2 : from ? 1 : 0) : Math.min(hi, Math.max(lo, raw))
  return Math.min(1, Math.max(0, placed))
}
