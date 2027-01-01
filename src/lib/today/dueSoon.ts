// src/lib/today/dueSoon.ts
//
// A done-by date (tasks.due_on; Scott, 2026-11-13: "amazon items need to show
// a bit before today"). A task with one comes into Today's To do from
// DUE_LEAD_DAYS before it, wearing "by Mon 16", then "due tomorrow", "due
// today", and "was due Mon 16" once it has passed and is still open.
// Pure; never writes.
import type { Task } from '@/types/task'

export const DUE_LEAD_DAYS = 3

const dayNumber = (d: Date) => Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86_400_000)

/** Whole days from `viewed` to `due` (negative once it has passed). */
export function daysUntil(due: Date, viewed: Date): number {
  return dayNumber(due) - dayNumber(viewed)
}

/** On the viewed day's To do: open and due within the lead days (or overdue),
 *  or ticked off on that very day. A task planned for a day still to come waits
 *  for that day, and a day ahead holds only what is due on it: every late task
 *  used to repeat on every day to come (Scott, 2027-01-01). */
export function isDueSoon(task: Pick<Task, 'dueOn' | 'completed' | 'completedAt' | 'scheduledFor'> & Partial<Pick<Task, 'bucket' | 'updatedAt'>>, viewed: Date, now: Date = new Date()): boolean {
  if (!task.dueOn) return false
  const days = daysUntil(task.dueOn, viewed)
  if (task.completed) {
    return !!task.completedAt && daysUntil(task.completedAt, viewed) === 0 && days <= DUE_LEAD_DAYS
  }
  const planned = task.scheduledFor
  // Put on Later after its date had passed: that was the answer.
  if (task.bucket === 'someday' && !planned && task.updatedAt && days < 0 && daysUntil(task.dueOn, task.updatedAt) < 0) return false
  if (daysUntil(viewed, now) > 0) return days === 0 && !(planned && daysUntil(planned, now) >= 0)
  if (planned && daysUntil(planned, viewed) > 0) return false
  return days <= DUE_LEAD_DAYS
}

const short = (d: Date) => `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}`

/** "by Mon 16", "due tomorrow", "due today", "was due Mon 16". */
export function dueLabel(due: Date, viewed: Date): string {
  const days = daysUntil(due, viewed)
  if (days < 0) return `was due ${short(due)}`
  if (days === 0) return 'due today'
  if (days === 1) return 'due tomorrow'
  return `by ${short(due)}`
}
