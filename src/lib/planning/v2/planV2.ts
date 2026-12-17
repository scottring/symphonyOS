// src/lib/planning/v2/planV2.ts
//
// Pure rules behind the v2 planning pages (docs/planning/2026-09-28-planning-v2.md).
// A plan page reads the SAME records v1 does — commitments, the completion flag,
// the someday bucket, planning_sessions — and only draws them differently.

import type { Task } from '@/types/task'
import type { CalendarEvent } from '@/hooks/useGoogleCalendar'
import { parseLocalYmd } from '@/lib/cadence/config'
import { timingRemoval } from '@/lib/planning/planActions'

const SWITCH_KEY = 'symphony-plan-v2'

/**
 * Is the v2 planning page on for this device? It is the default; `?plan=v1`
 * opts a device back to the old pages and `?plan=v2` returns it, both
 * remembered. A build with `VITE_PLAN_V2=false` turns it off everywhere.
 */
export function planV2Enabled(search: string = typeof location !== 'undefined' ? location.search : ''): boolean {
  const asked = new URLSearchParams(search).get('plan')
  try {
    if (asked === 'v2') localStorage.setItem(SWITCH_KEY, 'on')
    else if (asked === 'v1') localStorage.setItem(SWITCH_KEY, 'off')
    const stored = localStorage.getItem(SWITCH_KEY)
    if (stored === 'on') return true
    if (stored === 'off') return false
  } catch { /* storage blocked: fall through to the build default */ }
  if (asked === 'v2') return true
  // On for everyone (Scott, 2026-09-29: ship the redesign to the household);
  // ?plan=v1 still opts a device back to the old pages, and a build with
  // VITE_PLAN_V2=false turns it off everywhere.
  return import.meta.env.VITE_PLAN_V2 !== 'false'
}

/** The people on a row — a legacy single assignee reads as a one-person list. */
export function assigneesOf(t: Pick<Task, 'assignedToAll' | 'assignedTo'>): string[] {
  return t.assignedToAll ?? (t.assignedTo ? [t.assignedTo] : [])
}

/** The write and its receipt, the same words as the Week page's. */
export function assignmentWrite(t: Pick<Task, 'title' | 'assignedTo' | 'assignedToAll'>, ids: string[], members: readonly { id: string; name: string }[]) {
  const names = ids.flatMap((id) => members.find((m) => m.id === id)?.name ?? [])
  return {
    label: names.length ? `Assign “${t.title}” to ${names.join(', ')}` : `Unassign “${t.title}”`,
    patch: { assignedToAll: ids, assignedTo: ids[0] ?? undefined } as Partial<Task>,
    prev: { assignedToAll: t.assignedToAll, assignedTo: t.assignedTo } as Partial<Task>,
  }
}

/**
 * What became of a line on THIS period's plan. Read off the row's own records,
 * relative to the period on screen: a September line carried into October is
 * `carried` on September and `open` on October.
 */
export type LineFate = 'open' | 'done' | 'carried' | 'someday' | 'dropped'

function inPeriod(d: Date, start: Date, end: Date): boolean {
  return d.getTime() >= start.getTime() && d.getTime() < end.getTime()
}

export function lineFate(t: Task, level: 'month' | 'season', start: Date, end: Date): LineFate {
  if (t.completed) return 'done'
  const here = (t.commitments ?? []).filter((c) => c.level === level && inPeriod(c.periodStart, start, end))
  if (here.some((c) => c.status === 'open')) return t.bucket === 'someday' ? 'someday' : 'open'
  if (here.some((c) => c.status === 'carried')) return 'carried'
  // Someday ends the period's commitment too (the bucket write removes it), so
  // it is read before a removed commitment is taken to mean Dropped.
  if (t.bucket === 'someday') return 'someday'
  if (here.length > 0 && here.every((c) => c.status === 'removed')) return 'dropped'
  return 'open'
}

/**
 * Lines whose commitment to this period has ENDED — dropped, or parked for
 * someday. v1's list leaves them off (committedTo skips a removed commitment);
 * v2 keeps them as the period's record, and `lineFate` says which they are.
 */
export function endedIn(tasks: readonly Task[], level: 'month' | 'season', start: Date, end: Date): Task[] {
  return tasks.filter((t) => {
    const here = (t.commitments ?? []).filter((c) => c.level === level && inPeriod(c.periodStart, start, end))
    return here.length > 0 && here.every((c) => c.status === 'removed')
  })
}

/** The unfinished lines a close-out asks about: open, not done, not parked. */
export function closeOutCandidates(lines: readonly Task[], level: 'month' | 'season', start: Date, end: Date): Task[] {
  return lines.filter((t) => lineFate(t, level, start, end) === 'open')
}

/** The school's specials rotation ("Specials — Ella: PE · Kaleb: Music"): a
 *  reminder for the bag, read on the wall and the week, never a fixed date. */
export const SPECIALS = /^specials?\s*[—–:-]/i

/** Series that come round every week or more often, all-day ("Trash day")
 *  or timed (Boxing Tue & Thu, an every-school-day drop-off): the rhythm of
 *  the week, not a date in it. A monthly or yearly series (tuition due, a
 *  birthday) stays. Read off the instances given, so the read must reach
 *  past one occurrence. */
export function weeklySeries(events: readonly CalendarEvent[]): Set<string> {
  const days = new Map<string, number[]>()
  for (const e of events) {
    const series = e.recurring_event_id ?? e.recurringEventId
    const raw = e.start_time ?? e.startTime
    if (!series || !raw) continue
    const t = parseLocalYmd(raw.slice(0, 10)).getTime()
    if (!Number.isNaN(t)) days.set(series, [...(days.get(series) ?? []), t])
  }
  const out = new Set<string>()
  for (const [series, ts] of days) {
    const sorted = [...new Set(ts)].sort((a, b) => a - b)
    if (sorted.some((t, i) => i > 0 && t - sorted[i - 1] <= 7.5 * 86_400_000)) out.add(series)
  }
  return out
}

/**
 * The write for a line put down on a month's calendar, or back on its list.
 * A DAY dates it; a WEEK gives it that week (off its day, if it had one); the
 * LIST takes both away and leaves the month's own commitment.
 *
 * The week never rides with a stated commitment list: planPlacement honours
 * a stated list over the week the dialect names, so `{ commitments, bucket:
 * 'week', weekStart }` saved nothing (found live, 2026-09-28).
 */
export function lineDropUpdates(task: Task, target: { kind: 'day' | 'week'; at: Date } | { kind: 'list' }): Partial<Task> {
  if (target.kind === 'day') return { isAllDay: true, scheduledFor: target.at, bucket: 'timed' }
  if (target.kind === 'week') return { ...(task.scheduledFor ? timingRemoval(task, 'day').updates : {}), bucket: 'week', weekStart: target.at }
  return timingRemoval(task, 'all').updates
}
