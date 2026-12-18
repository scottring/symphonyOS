// A task that runs over several days ("family trip to New York, Dec 24-27"):
// scheduledFor is its first day and endsOn its last (inclusive). The same
// rules as the app's SymphonyTask.covers / lastDay / rangeLabel.

interface Ranged { scheduledFor?: Date | null; endsOn?: Date | null }

const dayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** Its last day: the end of a range, or its own day. Null when it has no day. */
export function lastDayOf(t: Ranged): Date | null {
  if (!t.scheduledFor) return null
  const first = dayOf(t.scheduledFor)
  const end = t.endsOn ? dayOf(t.endsOn) : null
  return end && end > first ? end : first
}

export const isRange = (t: Ranged): boolean => {
  const last = lastDayOf(t)
  return !!last && !!t.scheduledFor && last.getTime() !== dayOf(t.scheduledFor).getTime()
}

/** True on each of its days: its own day, or every day from the first through the last. */
export function covers(t: Ranged, day: Date): boolean {
  const last = lastDayOf(t)
  if (!last || !t.scheduledFor) return false
  const d = dayOf(day)
  return dayOf(t.scheduledFor) <= d && d <= last
}

/** "Dec 24–27", or "Dec 30 – Jan 2" across a month. Null for a one-day task. */
export function rangeLabel(t: Ranged): string | null {
  if (!isRange(t)) return null
  const first = t.scheduledFor!, last = lastDayOf(t)!
  const md = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear()
    ? `${md(first)}–${last.getDate()}`
    : `${md(first)} – ${md(last)}`
}
