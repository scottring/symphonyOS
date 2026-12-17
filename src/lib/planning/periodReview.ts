// The review by hand (Scott, 2026-10-17): a period's list gone through one
// open line at a time — Done, Move on, Someday, Let go — with two short notes
// and one Finish, no conversation. The same verbs as the rows' quick triage
// (2026-10-16) and the same writes; this file only reads where each line
// stands, from the data, so an Undo anywhere puts the line back in "Still open".
//
// A review is not a plan: it is stored as `notes.periodReview` on the REVIEWED
// period's planning_sessions row (usePeriodReview), never `savedAt`, so it
// never marks a period planned.

import type { Task, PlacementLevel } from '@/types/task'
import type { Seasons } from '@/lib/cadence/seasons'
import { committedTo } from '@/lib/placement/model'

/** open: still to decide · done · moved: carried on to a later period ·
 *  skipped: a routine's occurrence let pass. */
export type ReviewState = 'open' | 'done' | 'moved' | 'skipped'

/** Where a task on a week, month or season list stands. Undefined: it is not
 *  on the list any more (removed from the period, or sent to Someday). */
export function taskReviewState(
  task: Task, level: PlacementLevel, start: Date, opts: { isCurrent: boolean; seasons?: Seasons },
): ReviewState | undefined {
  const c = committedTo(task, level, start, opts)
  if (!c) return undefined
  if (task.completed || (c !== 'legacy' && c.status === 'done')) return 'done'
  if (c !== 'legacy' && c.status === 'carried') return 'moved'
  return 'open'
}

const monthDay = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

/** A week named by its dates, never its number (Scott, 2026-10-17: "not
 *  clear which week"): "this week", "the week of Oct 10". */
export function weekPhrase(start: Date, today: Date = new Date()): string {
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7)
  return today >= start && today < end ? 'this week' : `the week of ${monthDay(start)}`
}

/** When a week's line falls: "Sat, Oct 17 · 10:30 AM", "Tue, Oct 20", or "No day yet". */
export function dayNote(at: Date | undefined, timed = false): string {
  if (!at) return 'No day yet'
  const day = at.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  return timed ? `${day} · ${at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : day
}

/** A line moved on from this period: where to, when the record says. Null
 *  while it is still this period's (open or done here). */
export function movedOn(
  task: Task, level: PlacementLevel, start: Date, opts: { isCurrent: boolean; seasons?: Seasons },
): { to?: Date } | null {
  const c = committedTo(task, level, start, opts)
  if (!c || c === 'legacy' || c.status !== 'carried' || task.completed) return null
  return { to: c.carriedTo }
}

/** A week's line: a task committed to the week, or given a day in it (most
 *  week tasks have a day and no week commitment). */
export function weekReviewState(task: Task, weekStart: Date, opts: { isCurrent: boolean }): ReviewState | undefined {
  const committed = taskReviewState(task, 'week', weekStart, opts)
  if (committed) return committed
  const at = task.scheduledFor
  const end = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 7)
  if (!at || at < weekStart || at >= end) return undefined
  return task.completed ? 'done' : 'open'
}

/** How many of a period's last days count as its end, when looking back at it
 *  makes sense: a week's last day, a month's last three, a season's or a
 *  year's last week. */
export const REVIEW_WINDOW_DAYS = { week: 1, month: 3, season: 7, year: 7 } as const

/**
 * Which review a period's page offers (Scott, 2026-10-17: "why do we have a
 * review this week button before we've even really started the week?").
 * A period over, or in its last days: its own ('this'). Under way: the one
 * before it ('previous'), for the page to offer while that one is unreviewed.
 * Not begun: none.
 */
export function reviewTarget(bounds: { start: Date; end: Date }, now: Date, windowDays: number): 'this' | 'previous' | 'none' {
  if (now < bounds.start) return 'none'
  const opens = new Date(bounds.end.getFullYear(), bounds.end.getMonth(), bounds.end.getDate() - windowDays)
  return now >= opens ? 'this' : 'previous'
}
