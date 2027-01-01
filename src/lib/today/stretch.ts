// Several days from one conversation: a weekend, a trip, a school break
// (Scott, 2027-01-01). Each day is the same live day (liveDay.ts) with the one
// draft applied, so a thing moved from Saturday to Sunday leaves one and
// arrives on the other. PURE.

import type { TimelineItem } from '@/types/timeline'
import type { ChangeOp, ChangeSet } from '@/lib/canvas/changeCard'
import { localYmd, parseLocalYmd } from '@/lib/cadence/config'
import { routineIdOfRow } from '@/components/schedule/todayPreview'
import { buildLiveDay, type LiveCard, type LiveDay } from './liveDay'
import type { LiveKidDay, LiveKidNote } from './liveKids'

export const MAX_DAYS = 14
/** Up to this many stand side by side; more are a strip with one day open. */
export const SIDE_BY_SIDE = 3
const EVENING = 16

export interface Stretch { from: string; to: string }
/** A day of the stretch as saved. */
export interface SavedDay { ymd: string; items: readonly TimelineItem[]; todo: readonly TimelineItem[]; allDay: readonly { id: string; title: string }[]; dinner?: string | null }
export interface StretchDay {
  ymd: string; date: Date; day: LiveDay; allDay: SavedDay['allDay']; dinner?: string | null
  /** What to draw: the draft's changes and real plans. */
  cards: LiveCard[]
  /** Ordinary routines left out of the picture, and things before Friday evening. */
  routines: number; earlier: number
  changed: boolean
}
export interface StretchView { days: StretchDay[]; also: LiveDay['also']; kids: LiveKidNote[] }

const ok = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && localYmd(parseLocalYmd(v)) === v
export const shiftYmd = (ymd: string, by: number) => { const d = parseLocalYmd(ymd); return localYmd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + by)) }
export const lengthOf = (s: Stretch) => Math.round((Date.parse(`${s.to}T12:00:00Z`) - Date.parse(`${s.from}T12:00:00Z`)) / 86_400_000) + 1
export const daysOf = (s: Stretch) => Array.from({ length: lengthOf(s) }, (_, i) => shiftYmd(s.from, i))

/** Two to fourteen real days in order, or nothing. */
export function stretchFrom(from: string | null, to: string | null): Stretch | null {
  if (!ok(from) || !ok(to)) return null
  const n = lengthOf({ from, to })
  return n >= 2 && n <= MAX_DAYS ? { from, to } : null
}

/** The stretch open for talking at this address. */
export function liveStretchAt(pathname: string, search: string): Stretch | null {
  const q = new URLSearchParams(search)
  return pathname === '/today' && q.get('live') === '1' ? stretchFrom(q.get('from'), q.get('to')) : null
}

/** The weekend a day belongs to, Friday evening through Sunday. Days already
 *  over are left out, and on a Sunday it is the next one. */
export function weekendOf(ymd: string, today: string): Stretch {
  const dow = parseLocalYmd(ymd).getDay()
  let fri = shiftYmd(ymd, dow === 0 ? -2 : 5 - dow)
  while (shiftYmd(fri, 2) <= today) fri = shiftYmd(fri, 7)
  return { from: fri < today ? today : fri, to: shiftYmd(fri, 2) }
}
export const isWeekend = (s: Stretch) => lengthOf(s) <= 3 && parseLocalYmd(s.to).getDay() === 0 && [5, 6].includes(parseLocalYmd(s.from).getDay())

const monthDay = (ymd: string) => parseLocalYmd(ymd).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
export function stretchWords(s: Stretch, today: string): { title: string; dates: string } {
  const sameMonth = s.from.slice(0, 7) === s.to.slice(0, 7)
  const dates = `${monthDay(s.from)} to ${sameMonth ? Number(s.to.slice(8)) : monthDay(s.to)}`
  if (!isWeekend(s)) return { title: `${lengthOf(s)} days`, dates }
  const now = weekendOf(today, today).to
  return { title: s.to === now ? 'This weekend' : s.to === shiftYmd(now, 7) ? 'Next weekend' : 'The weekend', dates }
}

/** Where a moved thing stands now, as saved on another day of the stretch. */
export function savedElsewhere(days: readonly SavedDay[], op: ChangeOp, ymd: string): { item: TimelineItem; from: Date } | undefined {
  for (const d of days) {
    if (d.ymd === ymd || (op.op === 'routine_move' && d.ymd !== op.date)) continue
    const item = [...d.items, ...d.todo].find((i) => op.taskId ? i.id === `task-${op.taskId}` : op.eventId ? i.id === `event-${op.eventId}` : op.routineId ? routineIdOfRow(i.id) === op.routineId : false)
    if (item) return { item, from: parseLocalYmd(d.ymd) }
  }
}

export function buildStretch({ stretch, saved, set, whoOf, before, kids = [], today }: {
  stretch: Stretch; saved: readonly SavedDay[]; set: ChangeSet | null
  whoOf?: (item: TimelineItem) => readonly string[]; before?: ReadonlyMap<string, string>; kids?: readonly LiveKidDay[]; today: string
}): StretchView {
  const ops = set?.ops ?? []
  const fridayFirst = isWeekend(stretch) && parseLocalYmd(stretch.from).getDay() === 5
  const days = daysOf(stretch).map((ymd, i): StretchDay => {
    const s = saved.find((d) => d.ymd === ymd)
    const date = parseLocalYmd(ymd)
    const day = buildLiveDay({ day: date, items: s?.items ?? [], todo: s?.todo ?? [], set, whoOf, before, kids, today, elsewhere: (op) => savedElsewhere(saved, op, ymd) })
    const all = day.rows.filter((r): r is LiveCard => r.kind === 'card')
    const plans = all.filter((c) => !c.small)
    const evening = (c: LiveCard) => c.drafted || c.end.getTime() > new Date(date.getFullYear(), date.getMonth(), date.getDate(), EVENING).getTime()
    const cards = fridayFirst && i === 0 ? plans.filter(evening) : plans
    return {
      ymd, date, day, allDay: s?.allDay ?? [], dinner: s?.dinner, cards, routines: all.length - plans.length, earlier: plans.length - cards.length,
      changed: all.some((c) => c.drafted) || day.loose.some((l) => l.tag),
    }
  })
  // Said once for the whole stretch: only what no day's picture shows.
  const own = <T,>(key: string, ymd: string | undefined, pick: (d: LiveDay) => T | undefined) => pick((days.find((d) => d.ymd === ymd) ?? days[0]).day) ?? days.map((d) => pick(d.day)).find(Boolean)
  const also = ops.flatMap((o) => {
    if (!days.every((d) => d.day.also.some((a) => a.key === o.key))) return []
    const a = own(o.key, o.date, (d) => d.also.find((x) => x.key === o.key))
    const day = o.op === 'routine_skip' && o.date ? parseLocalYmd(o.date).toLocaleDateString('en-US', { weekday: 'long' }) : null
    return a ? [day && !o.question ? { ...a, where: `Skipped ${day}` } : a] : []
  })
  const notes = ops.flatMap((o) => { const k = o.kid && own(o.key, o.kid.day, (d) => d.kids.find((x) => x.key === o.key)); return k ? [k] : [] })
  return { days, also, kids: notes }
}
