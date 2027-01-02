import type { ScheduleActionsValue } from '@/contexts/ScheduleActionsContext'
import type { TimelineItem } from '@/types/timeline'
import type { Routine } from '@/types/actionable'
import { parseRoutineTimelineId } from '@/lib/today/doseExpansion'

/** Exactly these people on a saved thing, with one Undo. The writers are the
 *  ones its own controls use (CardActions.tsx); the one for tasks says what it
 *  did and can be undone by itself. */
export function putPeople(ctx: Pick<ScheduleActionsValue, 'onAssignTaskAll' | 'onAssignEventAll' | 'onAssignRoutineAll' | 'onRegisterUndo'>, item: TimelineItem, ids: string[], before: readonly string[], said: string) {
  if (item.type === 'task') { if (item.originalTask) void ctx.onAssignTaskAll?.(item.originalTask.id, ids); return }
  const event = item.type === 'event' ? item.id.replace('event-', '') : undefined
  const put = event ? ctx.onAssignEventAll && ((to: string[]) => ctx.onAssignEventAll!(event, to))
    : item.type === 'routine' ? ctx.onAssignRoutineAll && ((to: string[]) => ctx.onAssignRoutineAll!(parseRoutineTimelineId(item.id).routineId, to)) : undefined
  if (!put) return
  put(ids)
  ctx.onRegisterUndo?.(said, () => put([...before]))
}

/** Keep a routine on the timeline at its time, checked off or not, or go back
 *  to showing it only while they do it. It is the same switch as "On the
 *  timeline" on the routine's own page, so it holds on every device. */
export function showRoutine(ctx: Pick<ScheduleActionsValue, 'onUpdateRoutine' | 'onRegisterUndo'>, routine: Routine | undefined, on: boolean) {
  if (!routine || !ctx.onUpdateRoutine) return
  const before = { show_on_timeline: routine.show_on_timeline, show_on_day_grid: !!routine.show_on_day_grid }
  ctx.onUpdateRoutine(routine.id, on ? { show_on_timeline: true, show_on_day_grid: true } : { show_on_day_grid: false })
  ctx.onRegisterUndo?.(on ? `“${routine.name}” stays on the timeline` : `“${routine.name}” shows only while you’re doing it`, () => ctx.onUpdateRoutine!(routine.id, before))
}
