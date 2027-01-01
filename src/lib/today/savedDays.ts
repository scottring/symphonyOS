// Each day of a stretch as saved, from the same selectors the day page uses,
// so a day looks the same here as when it is opened alone. PURE: unlike
// useScheduleFiltering it never writes prep tasks for the days it reads.

import type { ActionableInstance, Routine } from '@/types/actionable'
import type { DaySection } from '@/lib/timeUtils'
import type { CalendarEvent } from '@/hooks/useGoogleCalendar'
import { localYmd, parseLocalYmd } from '@/lib/cadence/config'
import { computeTodayData } from './computeTodayData'
import { lateItems, lateSince } from './late'
import { deferredInRoutineIds } from './deferredRoutines'
import { splitDayRoutines } from './dayRoutines'
import { routinesForViewedDate } from './routinesForDate'
import { parseSpecials } from './specials'
import type { SavedDay } from './stretch'
import type { TodayDataInput } from './types'

const TIMED: DaySection[] = ['earlyMorning', 'morning', 'afternoon', 'evening', 'night']
const DINNER = /^dinner\s*[—:–-]\s*/i

/** A "Dinner: …" on the calendar, when nothing is in the meal plan. */
export function calendarDinner(events: readonly CalendarEvent[], ymd: string): string | null {
  const e = events.find((x) => { const at = x.start_time ?? x.startTime; return DINNER.test(x.title ?? '') && !!at && localYmd(new Date(at)) === ymd })
  return e ? (e.title ?? '').replace(DINNER, '').trim() : null
}

/** The instances that say something about one day, out of a range of them. */
export const instancesOn = (all: readonly ActionableInstance[], ymd: string) =>
  all.filter((i) => i.date === ymd || (!!i.deferred_to && localYmd(new Date(i.deferred_to)) === ymd))

export function savedDays({ days, base, instances, allRoutines, routinesOn, dinners }: {
  days: readonly string[]
  /** What the day page computes from, for any day: only the day changes. */
  base: TodayDataInput
  instances: readonly ActionableInstance[]
  allRoutines: Routine[]
  routinesOn: (day: Date) => Routine[]
  dinners: ReadonlyMap<string, { title: string }>
}): SavedDay[] {
  return days.map((ymd) => {
    const viewedDate = parseLocalYmd(ymd)
    const dateInstances = instancesOn(instances, ymd)
    const off = new Set(dateInstances.flatMap((i) => (i.entity_type === 'calendar_event' && (i.status === 'skipped' || i.status === 'deferred') ? [i.entity_id] : [])))
    const data = computeTodayData({
      ...base, viewedDate, dateInstances,
      events: base.events.filter((e) => !off.has(e.google_event_id || e.id)),
      routines: routinesForViewedDate(routinesOn(viewedDate), allRoutines, dateInstances, viewedDate),
    })
    const { grouped } = data
    const split = splitDayRoutines(TIMED.flatMap((s) => grouped[s] ?? []), { placed: deferredInRoutineIds(dateInstances, viewedDate) })
    const allday = grouped.allday ?? []
    const listed = [...allday, ...(grouped.unscheduled ?? [])].filter((i) => i.type !== 'event' && !i.isSubtask)
      // Due on a later day of the stretch: it stands there, not here too.
      .filter((i) => { const t = i.originalTask; return !(t?.dueOn && !t.completed && !lateSince(t, viewedDate) && localYmd(t.dueOn) > ymd && days.includes(localYmd(t.dueOn)) && !(t.scheduledFor && localYmd(t.scheduledFor) === ymd)) })
    return {
      ymd,
      items: [...split.grid, ...split.quiet].filter((i) => !i.originalRoutine?.background),
      // Late work is on today alone: both pools are empty on any other day.
      todo: [...listed, ...lateItems(data, listed).filter((i) => !i.completed)],
      allDay: allday.filter((i) => i.type === 'event' && !parseSpecials(i.title) && !DINNER.test(i.title)).map((i) => ({ id: i.id, title: i.title })),
      dinner: dinners.get(ymd)?.title ?? calendarDinner(base.events, ymd),
    }
  })
}
