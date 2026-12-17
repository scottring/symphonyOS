// src/lib/planning/goalSteps.ts
//
// A goal holds the work that serves it. `goal_task_id` names the is_goal row a
// task belongs under; this module is the only place that reads it, so the
// pages stay presentational and the rule lives in one testable spot.
//
// One level only. A step under a step is a hierarchy nobody asked for — the
// planning cadence already has altitudes — so a goalTaskId pointing at a
// non-goal row is ignored and the row stays loose.

import type { Task } from '@/types/task'
import { placementFateOf, type PlacementLevel } from '@/lib/placement/model'

const byCreation = (a: Task, b: Task) => a.createdAt.getTime() - b.createdAt.getTime()

/**
 * The steps that travel with a goal when it is kept into the next period.
 *
 * Open work only. A finished step is this period's record and stays where it
 * was done; a step already placed lower (on a week, or a day) is carrying on
 * on its own list and is not re-decided here. `level` is the goal's level —
 * "placed lower" is judged from there.
 */
export function stepsThatCarryForward(goalId: string, tasks: readonly Task[], level: PlacementLevel = 'month'): Task[] {
  return tasks
    .filter((t) => t.goalTaskId === goalId && !t.completed && placementFateOf(t, level) === 'open')
    .sort(byCreation)
}

/**
 * Goal id → title, for the quiet line Today and /week draw under a step.
 *
 * Built from the caller's OWN task list, which RLS has already filtered: a
 * goal the reader may not see is simply absent from the map, so its title
 * cannot leak through a step that is shared. Only is_goal rows go in — the
 * same rule splitGoalRows applies, in the same module, so the two cannot drift.
 */
export function goalTitleMap(tasks: readonly Task[]): Map<string, string> {
  return new Map(
    tasks.filter((t) => t.isGoal === true).map((t) => [t.id, t.title] as const),
  )
}
