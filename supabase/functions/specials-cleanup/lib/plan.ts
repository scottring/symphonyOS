// What to take off the calendar and what to put back. PURE.
import { isNoSchoolTitle, parseSpecials } from '../../_shared/noSchool.ts'

/** The parts of a normalized Google event this needs. All-day entries carry
 *  noon-UTC dates and an exclusive end (calendar-providers/google.ts). */
export interface EventRow {
  google_event_id: string
  title: string
  start_time: string
  end_time: string
  all_day: boolean
  recurring_event_id: string | null
}

/** One special this job took off (table specials_removed). */
export interface RemovedRow {
  event_id: string
  day: string
  restored_at: string | null
}

export interface Removal { event_id: string; day: string; title: string; reason: string }
export interface Plan { remove: Removal[]; restore: RemovedRow[] }

const ymd = (iso: string) => iso.slice(0, 10)

function closureOn(events: readonly EventRow[], day: string): string | null {
  const e = events.find((x) => x.all_day && isNoSchoolTitle(x.title) && ymd(x.start_time) <= day && day < ymd(x.end_time))
  return e ? e.title.trim() : null
}

/** From `today` on:
 *  - remove: one day of a repeating, all-day specials line on a no-school day.
 *    One already removed that is back was put back by a person: leave it.
 *  - restore: one this job removed whose day is a school day again. Only when
 *    the whole calendar was read (`whole`), or a missed page would look like
 *    a closure that went away. */
export function planCleanup(events: readonly EventRow[], removed: readonly RemovedRow[], today: string, whole: boolean): Plan {
  const standing = new Set(removed.filter((r) => !r.restored_at).map((r) => r.event_id))
  const remove: Removal[] = []
  for (const e of events) {
    const day = ymd(e.start_time)
    if (!e.all_day || !e.recurring_event_id || day < today || standing.has(e.google_event_id) || !parseSpecials(e.title)) continue
    const reason = closureOn(events, day)
    if (reason) remove.push({ event_id: e.google_event_id, day, title: e.title, reason })
  }
  const restore = whole ? removed.filter((r) => !r.restored_at && r.day >= today && !closureOn(events, r.day)) : []
  return { remove, restore }
}
