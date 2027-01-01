// What is late, on Today's own list (Scott, 2027-01-01: "i don't know where
// the list of todos comes from"). Unfinished work used to leave Today two days
// after its date, and the picture drew none of it: it sat in the Inbox under
// "Expired" with nothing on Today to say so. Every late task is on Today now,
// at any age, marked with the day it was for. PURE; never writes.
import type { Task } from '@/types/task'
import { taskToTimelineItem, type TimelineItem } from '@/types/timeline'
import { lastDayOf } from '@/lib/tasks/dateRange'
import { daysBetween } from './taskPools'

/** The day an open task was for, once that has passed: its done-by date, else
 *  the last of its own days. Planned for today or later, it isn't late: it has
 *  a day again. */
export function lateSince(t: Pick<Task, 'dueOn' | 'scheduledFor' | 'endsOn'>, today: Date): { on: Date; due: boolean } | null {
  const last = lastDayOf(t)
  if (last && daysBetween(last, today) <= 0) return null
  if (t.dueOn && daysBetween(t.dueOn, today) > 0) return { on: t.dueOn, due: true }
  return last ? { on: last, due: false } : null
}

/** "Was due Wed, Dec 16", "From Mon, Dec 21". */
export function lateWords(t: Pick<Task, 'dueOn' | 'scheduledFor' | 'endsOn'>, today: Date): string | null {
  const late = lateSince(t, today)
  if (!late) return null
  const day = late.on.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric',
    ...(late.on.getFullYear() < today.getFullYear() - 1 ? { year: 'numeric' } : {}) })
  return `${late.due ? 'Was due' : 'From'} ${day}`
}

/** Late tasks the day's list doesn't already hold, newest first. Both halves of
 *  the overdue pool: age decides the order, never whether you can see it. */
export function lateItems(data: { overdueTasks: readonly Task[]; slippedTasks: readonly Task[] }, listed: readonly { id: string }[]): TimelineItem[] {
  const seen = new Set(listed.map((i) => i.id))
  return [...data.overdueTasks, ...data.slippedTasks]
    .filter((t) => !t.isGoal && !seen.has(`task-${t.id}`) && !!seen.add(`task-${t.id}`))
    .sort((a, b) => (lastDayOf(b)?.getTime() ?? 0) - (lastDayOf(a)?.getTime() ?? 0))
    .map((t) => taskToTimelineItem(t))
}
