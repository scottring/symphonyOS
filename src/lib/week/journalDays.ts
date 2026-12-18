// The Week page's days, assembled (moved out of WeekViewV2 so the rules can be
// tested on their own). What a day holds, and two things the grid adds
// (spec 2026-10-03-week-grid-design §5, §6):
//
//   foldedRoutines  a day's untimed routine occurrences, drawn behind one
//                   "Routines · N" line; timed ones stay among the entries
//   weekend         "Sometime this weekend": the weekend's window work, once —
//                   Weekend-rule routines nobody has given a day or done, and
//                   tasks planned for the weekend with no day
import { covers, isRange } from '@/lib/tasks/dateRange'
import type { Task } from '@/types/task'
import type { CalendarEvent } from '@/hooks/useGoogleCalendar'
import type { ActionableInstance } from '@/types/actionable'
import type { TimelineItem } from '@/types/timeline'
import { localYmd, parseLocalYmd } from '@/lib/cadence/config'
import { focusDays } from '@/lib/placement/model'
import { eventDays, isMultiDayEvent } from '@/lib/week/journalSpread'
import { routineDayIndex, routineDayState, routineIdOf } from '@/lib/planning/weekDensity'
import { weekendBand, sometimeThisWeekend } from '@/lib/week/weekendBand'
import { assigneesOf } from '@/lib/planning/v2/planV2'
import { compareSortOrder } from '@/lib/today/taskOrdering'
import { carriedFrom as carriedFromLabel, type CarriedRoutine } from '@/lib/today/carriedRoutines'

export interface JournalEntry {
  /** Selectable id — 'task-<uuid>', 'event-<id>', 'routine-<id>'. */
  id: string
  kind: 'event' | 'task' | 'routine'
  /** Present when the entry has a time. */
  time?: Date
  /** When it ends, when known (the day's shape; a time alone takes 30 min). */
  end?: Date
  title: string
  subtitle?: string
  completed: boolean
  /** Tasks: the row. */
  task?: Task
  /** Routines: the occurrence's routine id, for completion. */
  routineId?: string
  /** Who carries it (family member ids); none for a calendar event. */
  people?: string[]
  /** Routines: on the week's grid (Scott, 2026-11-08: none shows there
   *  unless tagged): its "Show on the week" switch is on, or someone gave
   *  this occurrence its day. */
  onWeek?: boolean
  /** Routines: carried onto today ("Keep it until it's done") — the missed
   *  occurrence's own date, which a tick writes. */
  carriedFrom?: Date
}

export interface JournalDay {
  date: Date
  /** Local YYYY-MM-DD. */
  key: string
  /** Single-day all-day calendar events (a holiday, "no school"). */
  notes: CalendarEvent[]
  /** Timed entries in time order, then untimed tasks in day order
   *  (`byDayOrder`). A Week column reads its tasks through `inDayOrder`. */
  entries: JournalEntry[]
  /** Untimed routine occurrences that are the day's, behind one fold line. */
  foldedRoutines: JournalEntry[]
  /** Untimed routine occurrences not chosen for the day. */
  available: TimelineItem[]
  dinners: { event: CalendarEvent; label: string }[]
}

/** The weekend in this week: where Saturday and Sunday sit (Sunday null when
 *  it belongs to another weekend — a Sunday-start week) and its window work. */
export interface JournalWeekend {
  satIndex: number
  sunIndex: number | null
  sometime: JournalEntry[]
}

export interface BuildJournalDaysArgs {
  weekStart: Date
  dayCount: number
  /** The tasks the page draws (dated or chosen for a day). */
  tasks: Task[]
  /** Tasks planned for a weekend (weekendStart) with no day of their own. */
  weekendTasks?: Task[]
  userId: string | null | undefined
  eventItems: TimelineItem[]
  events: CalendarEvent[]
  dinnersByDay: Map<string, { event: CalendarEvent; label: string }[]>
  routineItems: TimelineItem[]
  instances: ActionableInstance[]
  labelFor: (t: Task) => string | undefined
}

export function buildJournalDays(a: BuildJournalDaysArgs): { days: JournalDay[]; weekend: JournalWeekend | null } {
  const days: JournalDay[] = Array.from({ length: a.dayCount }, (_, i) => {
    const date = new Date(a.weekStart)
    date.setDate(date.getDate() + i)
    return { date, key: localYmd(date), notes: [], entries: [], foldedRoutines: [], available: [], dinners: [] }
  })
  const byKey = new Map(days.map((d) => [d.key, d]))
  const timed = new Map(days.map((d) => [d.key, [] as JournalEntry[]]))
  const untimed = new Map(days.map((d) => [d.key, [] as JournalEntry[]]))

  // Tasks: timed ones at their time; untimed ones on the day they are dated
  // to, or the day they were CHOSEN for (a week-list task chosen for
  // Thursday keeps its list but is Thursday's work).
  const seen = new Set<string>()
  for (const t of a.tasks) {
    const entry = (time?: Date): JournalEntry => ({
      id: `task-${t.id}`, kind: 'task', time, end: time ? (t as Task & { endTime?: Date }).endTime : undefined, title: t.title, subtitle: a.labelFor(t), completed: t.completed, task: t, people: assigneesOf(t),
    })
    // A range is on each of its days that the page shows, without a time.
    if (isRange(t)) {
      const keys = [...byKey.keys()].filter((k) => covers(t, parseLocalYmd(k)))
      if (keys.length) {
        seen.add(t.id)
        for (const k of keys) untimed.get(k)!.push(entry())
        continue
      }
    }
    if (t.scheduledFor) {
      const key = localYmd(t.scheduledFor)
      if (byKey.has(key)) {
        seen.add(t.id)
        if (t.isAllDay) untimed.get(key)!.push(entry())
        else timed.get(key)!.push(entry(t.scheduledFor))
        continue
      }
    }
    // Chosen for a day (this person's focus; legacy planned_on when the row
    // has no focus rows) — drawn on that day, untimed.
    if (!seen.has(t.id)) {
      for (const key of focusDays(t, a.userId ?? undefined)) {
        if (byKey.has(key)) { untimed.get(key)!.push(entry()); break }
      }
    }
  }

  for (const item of a.eventItems) {
    if (!item.startTime) continue
    const key = localYmd(item.startTime)
    if (!byKey.has(key)) continue
    const source = item.originalEvent as CalendarEvent | undefined
    // A multi-day timed event (on call Mon 9am → Fri 5pm) is listed once
    // above the days, not as an entry on its first day.
    if (source && isMultiDayEvent(source)) continue
    timed.get(key)!.push({ id: item.id, kind: 'event', time: item.startTime, end: item.endTime ?? undefined, title: item.title, subtitle: item.subtitle, completed: false })
  }

  for (const ev of a.events) {
    const span = eventDays(ev)
    if (!span || !span.allDay || span.first !== span.last) continue
    byKey.get(span.first)?.notes.push(ev)
  }

  for (const [key, entries] of a.dinnersByDay) byKey.get(key)?.dinners.push(...entries)

  // The weekend: where Saturday sits, and Sunday when it is the same weekend.
  const band = weekendBand(days.map((d) => d.date))
  const satIndex = band?.satIndex ?? days.findIndex((d) => d.date.getDay() === 6)
  const sunIndex = band?.sunIndex ?? null
  const weekendIdx = new Set([satIndex, sunIndex].filter((i): i is number => i !== null && i >= 0))
  const stateOf = (routineId: string, key: string, r: TimelineItem) => routineDayState(routineId, key, r, a.instances)

  // Routine occurrences: with a time, chosen for the day, or due on it with
  // Show in Today on, they are the day's (timed among the entries, untimed
  // behind the fold); one whose rule leaves the day open and nobody chose is
  // only available — the same split Today and its pin make (dayPlan.ts). A
  // Weekend-rule occurrence nobody has given a day waits in Sometime instead.
  const windowItems = new Map<string, TimelineItem[]>()
  for (const r of a.routineItems) {
    const dayIndex = routineDayIndex(r.id)
    const day = days[dayIndex]
    if (!day) continue
    const routineId = routineIdOf(r.id)
    const { completed, planned, pinned, dayBound } = stateOf(routineId, day.key, r)
    const isWindow = r.originalRoutine?.recurrence_pattern.type === 'weekend' && weekendIdx.has(dayIndex)
    if (isWindow && !planned && !completed) {
      windowItems.set(routineId, [...(windowItems.get(routineId) ?? []), r])
      continue
    }
    const entry: JournalEntry = {
      id: r.id, kind: 'routine', time: r.startTime ?? undefined, end: r.startTime ? r.endTime ?? undefined : undefined, title: r.title, completed, routineId, people: routinePeople(r),
      onWeek: !!r.originalRoutine?.show_on_week || planned,
    }
    if (r.startTime) timed.get(day.key)!.push(entry)
    else if (planned || pinned || dayBound || completed) day.foldedRoutines.push(entry)
    else day.available.push({ ...r, completed })
  }

  let weekend: JournalWeekend | null = null
  if (satIndex >= 0) {
    const sat = days[satIndex].date
    const sun = new Date(sat.getFullYear(), sat.getMonth(), sat.getDate() + 1)
    const firstItem = new Map([...windowItems].map(([id, items]) => [id, items[0]]))
    const routines = [...firstItem.values()].flatMap((r) => (r.originalRoutine ? [r.originalRoutine] : []))
    const shownOn = (routineId: string, date: Date) =>
      (windowItems.get(routineId) ?? []).some((r) => days[routineDayIndex(r.id)]?.key === localYmd(date))
    const kept = sometimeThisWeekend({
      routines,
      weekend: { sat, sun },
      dayState: (id, key) => { const r = firstItem.get(id); return r ? stateOf(id, key, r) : { planned: false, completed: false } },
      // In view only: a Sunday outside this week counts as "not shown here".
      shows: (routine, date) => shownOn(routine.id, date),
    })
    const satKey = localYmd(sat)
    weekend = {
      satIndex,
      sunIndex,
      sometime: [
        ...kept.map((routine): JournalEntry => {
          const r = firstItem.get(routine.id)!
          return { id: r.id, kind: 'routine', time: r.startTime ?? undefined, title: r.title, completed: false, routineId: routine.id, people: routinePeople(r) }
        }),
        ...(a.weekendTasks ?? [])
          .filter((t) => !t.completed && !t.scheduledFor && t.weekendStart && localYmd(t.weekendStart) === satKey)
          .map((t): JournalEntry => ({ id: `task-${t.id}`, kind: 'task', title: t.title, subtitle: a.labelFor(t), completed: false, task: t, people: assigneesOf(t) })),
      ],
    }
  }

  for (const d of days) {
    const t = timed.get(d.key)!.sort((x, y) => x.time!.getTime() - y.time!.getTime())
    const u = untimed.get(d.key)!.sort(byDayOrder)
    d.entries = [...t, ...u]
    d.foldedRoutines.sort((x, y) => Number(x.completed) - Number(y.completed))
  }
  return { days, weekend }
}

type Orderable = Pick<JournalEntry, 'kind' | 'time' | 'title' | 'completed' | 'task'>

/**
 * A day's order (Task 13, Scott 2026-10-18: with two things shown a day, the
 * order IS the priority). Done waits at the end; then the manual order the
 * user dragged (`Task.sortOrder`, nulls last, the same one Today's All Day
 * reads); then time, a timed thing before an untimed one; then the title.
 * Routines and events carry no order of their own, so they sit among the
 * never-ordered by their time.
 */
export function byDayOrder(a: Orderable, b: Orderable): number {
  return Number(a.completed) - Number(b.completed)
    || compareSortOrder(a.task?.sortOrder, b.task?.sortOrder)
    || (a.time && b.time ? a.time.getTime() - b.time.getTime() : a.time ? -1 : b.time ? 1 : 0)
    || a.title.localeCompare(b.title)
}

/** A Week column's things in day order: the entries without the calendar
 *  events, which keep their time order and never move (Task 13). */
export function inDayOrder<T extends Orderable>(entries: T[]): T[] {
  return entries.filter((e) => e.kind !== 'event').sort(byDayOrder)
}

/** A routine's people: the day's own person when this occurrence has one
 *  (assigned_to_override), else its members, or its one legacy assignee. */
function routinePeople(r: TimelineItem): string[] {
  if (r.assigneeOverride) return [r.assigneeOverride]
  const routine = r.originalRoutine
  if (!routine) return []
  return routine.assigned_to_all ?? (routine.assigned_to ? [routine.assigned_to] : [])
}

/** "Keep it until it's done" on the Week page (Scott, 2026-11-12): today's
 *  day lists each carried routine first among its untimed work, "from Nov
 *  10", ticking the ORIGINAL occurrence — the same rows Today's "Still to do"
 *  draws (carriedRoutines.ts). Other days, and weeks without today, as built. */
export function withCarriedRoutines(days: JournalDay[], carried: readonly CarriedRoutine[], today: Date): JournalDay[] {
  if (carried.length === 0) return days
  const key = localYmd(today)
  return days.map((d) => {
    if (d.key !== key) return d
    const extra: JournalEntry[] = carried.map((c) => ({
      id: `routine-${c.routine.id}`, kind: 'routine', title: c.routine.name,
      subtitle: carriedFromLabel(c.dueOn, today), completed: false,
      routineId: c.routine.id, carriedFrom: c.date, onWeek: true,
      people: c.routine.assigned_to_all ?? (c.routine.assigned_to ? [c.routine.assigned_to] : []),
    }))
    const timed = d.entries.filter((e) => e.time)
    const untimed = d.entries.filter((e) => !e.time)
    return { ...d, entries: [...timed, ...extra, ...untimed] }
  })
}
