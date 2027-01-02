import type { ScheduleActionsValue } from '@/contexts/ScheduleActionsContext'
import type { TimelineItem } from '@/types/timeline'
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
