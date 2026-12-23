// The kitchen wall's Overview: what the family needs at a glance (Scott,
// 2026-12-17: "any school work/responsibilities that are due today, including
// overdue (or non-checked-for-completion) items along with any non-daily
// routines and current/upcoming appointments/responsibilities"). School has
// its own list (schoolTodo.ts); these are the other two: the rest of today,
// and the days ahead. PURE: `now` comes in.
import type { TimelineItem } from '@/types/timeline'
import type { FamilyMember } from '@/types/family'
import type { WallDayData } from '@/hooks/useWallData'
import { boardOwnersOf } from '@/components/wall-v2/wallLanes'
import { HOUSEHOLD_ID } from '@/components/wall-v2/wallEventAttribution'
import { currentTown, whereIs } from '@/lib/town/places'
import type { TownTask } from '@/lib/town/townNotes'
import { parseSpecials } from '@/lib/today/specials'
import { wallClock, type WallAnytimeRow, type WallTodayRow } from '@/lib/wall/wallMomentsModel'

export interface OverviewRow {
  key: string
  title: string
  /** "5:15" today, "Fri 4:00" ahead, "Fri" for the whole day; null when it has no hour. */
  time: string | null
  /** "Was due Tuesday", "Was 5:15": only what the row doesn't already say. */
  note: string | null
  late: boolean
  owners: string[]
  /** The tasks and routines a tick finishes; none for an appointment. */
  ids: string[]
  /** What a tap opens. */
  open: string | null
  /** Epoch ms of its time today, on rows that have one (open or gone by). */
  dueDay?: number
  at?: number
}

/** A row that is only tasks: those can move to another day; routines and
 *  events can't. */
export const taskIds = (r: { ids: string[] }) => (r.ids.length > 0 && r.ids.every((id) => id.startsWith('task-')) ? r.ids : [])

/** On the family calendar, not a chore: appointments, and tasks marked as an
 *  activity or an event (Scott, 2026-12-19: the kids' ice skating is a task). */
export const onCalendar = (r: Pick<WallTodayRow, 'kind' | 'category'>) => r.kind === 'event' || (r.kind === 'task' && (r.category === 'activity' || r.category === 'event'))

const DAY = 86_400_000
const dayNo = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY
/** "5:15p" → "5:15", "4p" → "4:00". */
const clock = (t: string) => { const m = t.match(/^(\d{1,2})(?::(\d{2}))?/); return m ? `${m[1]}:${m[2] ?? '00'}` : t }
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const ownersOf = (t: TownTask) => (t.assignedToAll?.length ? t.assignedToAll : t.assignedTo ? [t.assignedTo] : [])
const wasDue = (d: Date, now: Date) => `Was due ${d.toLocaleDateString('en-US', dayNo(now) - dayNo(d) < 7 ? { weekday: 'long' } : { month: 'long', day: 'numeric' })}`

/** Tasks kept in a building the family keeps off the wall (health, money,
 *  work): their names never show here either, whatever day they're on. */
export function offWallIds(tasks: TownTask[]): Set<string> {
  const off = currentTown().offWall
  return new Set(tasks.filter((t) => t.place === 'gifts' || off.has(whereIs(t.place)?.building.id ?? '')).map((t) => `task-${t.id}`))
}

/** The rest of today, once each: what's still ahead by the clock, what's late,
 *  what today's clock has passed and nobody has ticked, then the untimed. */
export function overviewToday(o: { rows: WallTodayRow[]; anytime: WallAnytimeRow[]; tasks: TownTask[]; now: Date }): OverviewRow[] {
  const { now } = o
  const hidden = offWallIds(o.tasks)
  const out: OverviewRow[] = []
  const add = (r: OverviewRow) => {
    const ids = r.ids.filter((id) => !hidden.has(id))
    if (r.ids.length && !ids.length) return
    if (ids.length && ids.every((id) => out.some((x) => x.ids.includes(id)))) return
    const twin = out.find((x) => same(x.title, r.title) && x.time === r.time && x.note === r.note)
    if (!twin) { out.push({ ...r, ids }); return }
    // The same thing on two people's lists is one row, and one tick.
    twin.ids.push(...ids.filter((id) => !twin.ids.includes(id)))
    twin.owners = [...new Set([...twin.owners, ...r.owners])]
  }
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const timed = (r: WallTodayRow): OverviewRow => ({ key: r.id, title: r.title, time: clock(r.time), note: null, late: false, owners: r.owners, ids: onCalendar(r) ? [] : [r.id], open: r.id, at: r.startsAt ?? dayStart + minutesOf(r.time) * 60_000 })
  for (const r of o.rows) if (!r.past) add(timed(r))
  const late = o.tasks
    .map((t) => ({ t, on: t.scheduledFor ?? t.dueOn ?? null }))
    .filter((x): x is { t: TownTask; on: Date } => !!x.on && dayNo(x.on) < dayNo(now))
    .sort((a, b) => b.on.getTime() - a.on.getTime())
  for (const { t, on } of late) add({ key: `task-${t.id}`, title: t.title, time: null, dueDay: on.getTime(), note: wasDue(on, now), late: true, owners: ownersOf(t), ids: [`task-${t.id}`], open: null })
  for (const r of o.rows) if (r.past && !onCalendar(r)) add({ ...timed(r), time: null, note: `Was ${clock(r.time)}`, late: true })
  for (const t of o.tasks) if (t.dueOn && dayNo(t.dueOn) === dayNo(now)) add({ key: `task-${t.id}`, title: t.title, time: null, note: 'Due today', late: false, owners: ownersOf(t), ids: [`task-${t.id}`], open: null })
  const untimed = [...o.anytime].sort((a, b) => Number(b.ids[0]?.startsWith('task-')) - Number(a.ids[0]?.startsWith('task-')))
  for (const a of untimed) add({ key: `any-${a.title}`, title: a.title, time: null, note: null, late: false, owners: a.owners, ids: a.ids, open: null })
  return out
}

/** The House's To do: today's chores with a time first, in time order (open
 *  at "7:30", gone by as "Was 7:30"), then the untimed. Appointments aren't
 *  chores: they stay on the calendar. */
export function houseTodo(rows: OverviewRow[]): OverviewRow[] {
  const chores = rows.filter((r) => r.ids.length > 0 || (!r.time && r.at == null))
  const when = (r: OverviewRow) => r.at ?? Infinity
  return [...chores.filter((r) => r.at != null).sort((a, b) => when(a) - when(b)), ...chores.filter((r) => r.at == null)]
}

/** One thing in "Coming up" (Scott, 2026-12-19: fill the strip with what is
 *  ahead and the kids' special days). */
export interface ComingItem {
  key: string
  title: string
  /** "4:00", or null for the whole day. */
  time: string | null
  owners: string[]
  /** What a tap opens; null for a special day. */
  open: string | null
}

export interface ComingDay { date: string; label: string; items: ComingItem[] }

/** The next seven days from `from` days away (1 = tomorrow; 2 at night, when
 *  the strip already shows tomorrow): appointments, tasks marked activity or
 *  event, and each child's special day. All-day first, then by the clock.
 *  Routines and chores never; off-wall things never. Days with nothing are
 *  left out. */
export function overviewComing(o: { days: WallDayData[]; tasks: TownTask[]; members: FamilyMember[]; now: Date; from: number }): ComingDay[] {
  const hidden = offWallIds(o.tasks)
  const out: ComingDay[] = []
  const days = [...o.days].sort((a, b) => a.date.getTime() - b.date.getTime())
  for (const d of days) {
    const ahead = dayNo(d.date) - dayNo(o.now)
    if (ahead < o.from || ahead >= o.from + 7) continue
    const items: (ComingItem & { at: number })[] = []
    const seen = new Set<string>()
    for (const it of Object.values(d.items).flat() as TimelineItem[]) {
      if (seen.has(it.id)) continue
      seen.add(it.id)
      if (it.completed || hidden.has(it.id)) continue
      const isTask = it.type === 'task' && (it.category === 'activity' || it.category === 'event')
      if (it.type !== 'event' && !isTask) continue
      if (isTask && it.isSubtask) continue
      const specials = it.type === 'event' ? parseSpecials(it.title) : null
      if (specials) {
        for (const sp of specials) {
          const kid = o.members.find((m) => same(m.name.split(' ')[0], sp.who.split(' ')[0]))
          const title = `${(kid?.name ?? sp.who).split(' ')[0]}: ${sp.special}`
          if (!items.some((x) => same(x.title, title))) items.push({ key: `special-${it.id}-${sp.who}`, title, time: null, owners: kid ? [kid.id] : [], open: null, at: -1 })
        }
        continue
      }
      const start = it.startTime && !it.allDay ? new Date(it.startTime) : null
      const time = start ? clock(wallClock(start)) : null
      const owners = boardOwnersOf(it, o.members).filter((id) => id !== HOUSEHOLD_ID)
      // The same thing on two people's lists is one row.
      const twin = items.find((x) => same(x.title, it.title) && x.time === time)
      if (twin) { twin.owners = [...new Set([...twin.owners, ...owners])]; continue }
      items.push({ key: it.id, title: it.title, time, owners, open: it.id, at: start ? start.getTime() : -1 })
    }
    if (!items.length) continue
    // All-day first (specials ahead of other all-day), then the clock.
    items.sort((a, b) => (a.at === b.at ? Number(b.key.startsWith('special-')) - Number(a.key.startsWith('special-')) : a.at - b.at))
    out.push({
      date: `${d.date.getFullYear()}-${String(d.date.getMonth() + 1).padStart(2, '0')}-${String(d.date.getDate()).padStart(2, '0')}`,
      label: d.date.toLocaleDateString('en-US', { weekday: 'short' }) + ' ' + d.date.getDate(),
      items: items.map(({ at: _at, ...r }) => r),
    })
  }
  return out
}

/** One of the day's timed things on the Overview's calendar (Scott,
 *  2026-12-19: the wall's right side as today's family calendar). */
export interface CalendarRow {
  key: string
  title: string
  /** "11:00". */
  time: string
  /** "12:00", or null for a short one. */
  end: string | null
  /** Where, or "3 steps". */
  sub: string | null
  owners: string[]
  open: string | null
  /** Over (faded); never on tomorrow's. */
  past: boolean
  /** Under way or starting soon; never on tomorrow's. */
  now: boolean
  /** Epoch ms it starts, for the now line and "more tonight". */
  at: number
}

export interface CalendarAllDay { key: string; title: string; owners: string[] }

export interface OverviewCalendar { allDay: CalendarAllDay[]; timed: CalendarRow[] }

/** "5:15p" → 17:15 as minutes after midnight; "7:20" is read as written. */
const minutesOf = (t: string) => {
  const m = t.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])?/i)
  if (!m) return 0
  const ap = m[3]?.toLowerCase()
  let h = Number(m[1])
  if (ap === 'p' && h < 12) h += 12
  if (ap === 'a' && h === 12) h = 0
  return h * 60 + Number(m[2] ?? 0)
}

/** A day of the family calendar, appointments only (Scott, 2026-12-19:
 *  routines and tasks are chores and never go on the strip; they're the
 *  House's To do): the day's timed events in time order, what's over included,
 *  its all-day events, and each child's special day. Health, money and work
 *  things never show. */
export function overviewCalendar(o: {
  rows: WallTodayRow[]
  days: WallDayData[]
  kids: { member: Pick<FamilyMember, 'id' | 'name'>; special: string | null; tomorrowSpecial: string | null }[]
  tasks: TownTask[]
  members: FamilyMember[]
  now: Date
  day: 'today' | 'tomorrow'
}): OverviewCalendar {
  const tomorrow = o.day === 'tomorrow'
  const start = new Date(o.now.getFullYear(), o.now.getMonth(), o.now.getDate() + (tomorrow ? 1 : 0)).getTime()
  const hidden = offWallIds(o.tasks)
  const timed: CalendarRow[] = []
  for (const r of o.rows) {
    if (!onCalendar(r) || hidden.has(r.id)) continue
    const time = clock(r.time)
    // The same thing on two people's calendars is one row.
    const twin = timed.find((x) => same(x.title, r.title) && x.time === time)
    if (twin) { twin.owners = [...new Set([...twin.owners, ...r.owners])]; continue }
    timed.push({
      key: r.id, title: r.title, time, end: r.end ? clock(r.end) : null, sub: r.sub, owners: [...r.owners], open: r.id,
      past: !tomorrow && r.past, now: !tomorrow && r.now, at: r.startsAt ?? start + minutesOf(r.time) * 60_000,
    })
  }
  timed.sort((a, b) => a.at - b.at)
  const allDay: CalendarAllDay[] = []
  const day = o.days.find((d) => dayNo(d.date) === dayNo(new Date(start)))
  for (const it of day ? Object.values(day.items).flat() : []) {
    if (it.type !== 'event' || !it.allDay || hidden.has(it.id) || /^specials\b/i.test(it.title)) continue
    if (allDay.some((a) => a.key === it.id || same(a.title, it.title))) continue
    allDay.push({ key: it.id, title: it.title, owners: boardOwnersOf(it, o.members).filter((id) => id !== HOUSEHOLD_ID) })
  }
  for (const k of o.kids) {
    const special = tomorrow ? k.tomorrowSpecial : k.special
    if (special) allDay.push({ key: `special-${k.member.id}`, title: `${k.member.name.split(' ')[0]}: ${special}`, owners: [k.member.id] })
  }
  return { allDay, timed }
}
