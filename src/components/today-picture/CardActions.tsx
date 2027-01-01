// src/components/today-picture/CardActions.tsx
//
// What you can do to a thing from its own card (Scott, 2026-12-31: "controls
// directly on the activity card: assign to; assign context; defer; etc").
// The old Today row's controls and the item panel's, through the same
// writers: nothing here has a rule of its own.

import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MoreHorizontal } from 'lucide-react'
import type { TimelineItem } from '@/types/timeline'
import type { TaskContext } from '@/types/task'
import { useOptionalScheduleActions } from '@/contexts/ScheduleActionsContext'
import { ContextPicker } from '@/components/triage/ContextPicker'
import { MultiAssigneeDropdown } from '@/components/family'
import { SnoozeButton } from '@/components/schedule/SnoozeButton'
import { RoutineMoveButton } from '@/components/schedule/RoutineMoveButton'
import { usePopoverFocus } from '@/hooks/usePopoverFocus'
import { wasWritten } from '@/hooks/useGatedTaskActions'
import { canActOn } from '@/lib/today/cardActions'
import { displayTitle } from '@/lib/today/displayTitle'
import { parseRoutineTimelineId } from '@/lib/today/doseExpansion'
import { dayRemovalWithUndo, isOnDay } from '@/lib/today/itemPanelDay'
import '@/styles/card-actions.css'

interface MenuItem { label: string; run: () => void; danger?: boolean }

function MoreMenu({ title, items }: { title: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false)
  const [sure, setSure] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const close = useCallback(() => { setOpen(false); setSure(false) }, [])
  usePopoverFocus(open, trigger, panel, close)
  useLayoutEffect(() => {
    const at = trigger.current?.getBoundingClientRect(), el = panel.current
    if (!open || !at || !el) return
    const below = at.bottom + 4
    const up = below + el.offsetHeight > window.innerHeight - 8 && at.top - el.offsetHeight - 4 > 8
    el.style.top = `${up ? at.top - el.offsetHeight - 4 : below}px`
    el.style.left = `${Math.max(8, Math.min(at.right - el.offsetWidth, window.innerWidth - el.offsetWidth - 8))}px`
    el.style.visibility = 'visible'
  })
  return <>
    <button ref={trigger} type="button" className="ca-more" aria-label={`More for ${title}`} title="More" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
      <MoreHorizontal size={20} aria-hidden="true" />
    </button>
    {open && createPortal(<>
      <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-[99] cursor-default" onClick={(e) => { e.stopPropagation(); close() }} />
      <div ref={panel} role="menu" aria-label={`More for ${title}`} className="ca-menu" style={{ top: 0, left: 0, visibility: 'hidden' }} onClick={(e) => e.stopPropagation()}>
        {items.map((i) => <button key={i.label} type="button" role="menuitem" className={i.danger ? 'is-danger' : undefined}
          onClick={() => { if (i.danger && !sure) { setSure(true); return } close(); i.run() }}>
          {i.danger && sure ? 'Delete for good?' : i.label}
        </button>)}
      </div>
    </>, document.body)}
  </>
}

export function CardActions({ item, people, day, onOpen }: {
  item: TimelineItem
  /** Who it is for now, as ids. */
  people: readonly string[]
  /** The day on screen: a deferral lands after it. */
  day: Date
  onOpen: (id: string) => void
}) {
  const ctx = useOptionalScheduleActions()
  if (!ctx || !canActOn(item)) return null
  const task = item.type === 'task' ? item.originalTask : undefined
  const event = item.type === 'event' ? item.id.replace('event-', '') : undefined
  const routine = item.type === 'routine' ? parseRoutineTimelineId(item.id) : undefined

  const live = !item.completed && !item.skipped
  const title = displayTitle(item.title)
  const occurrence = routine ? (routine.slot === null ? routine.routineId : `${routine.routineId}#${routine.slot}`) : ''

  const assign = task ? ctx.onAssignTaskAll && ((ids: string[]) => void ctx.onAssignTaskAll?.(task.id, ids))
    : event ? ctx.onAssignEventAll && ((ids: string[]) => ctx.onAssignEventAll?.(event, ids))
    : ctx.onAssignRoutineAll && ((ids: string[]) => ctx.onAssignRoutineAll?.(routine!.routineId, ids))
  const setContext = task ? ctx.onUpdateTask && ((context: TaskContext | undefined) => void ctx.onUpdateTask?.(task.id, { context }))
    : event ? ctx.onUpdateEventContext && ((context: TaskContext | undefined) => ctx.onUpdateEventContext?.(event, context ?? null))
    : ctx.onUpdateRoutine && ((context: TaskContext | undefined) => ctx.onUpdateRoutine?.(routine!.routineId, { context }))

  const change = async (message: string, updates: Parameters<NonNullable<typeof ctx.onUpdateTask>>[1], previous: typeof updates) => {
    if (!task || !(await wasWritten(ctx.onUpdateTask?.(task.id, updates)))) return
    ctx.onRegisterUndo?.(message, () => { void ctx.onUpdateTask?.(task.id, previous) })
  }

  const more: MenuItem[] = [{ label: event ? 'Open or change the time' : 'Open', run: () => onOpen(item.id) }]
  if (task) {
    more.push({ label: item.completed ? 'Mark not done' : 'Mark done', run: () => void ctx.onToggleTask(task.id) })
    if (live && ctx.onUpdateTask) {
      if (ctx.onToggleWaiting) more.push({ label: task.isWaiting ? 'Not waiting anymore' : 'Waiting on someone', run: () => ctx.onToggleWaiting?.(task.id) })
      more.push({
        label: task.needsDiscussion ? 'No need to talk about it' : 'Talk about it together',
        run: () => void change(task.needsDiscussion ? `“${title}” is off the list to talk about` : `“${title}” is on the list to talk about`, { needsDiscussion: !task.needsDiscussion }, { needsDiscussion: !!task.needsDiscussion }),
      })
      if (isOnDay(task, day)) more.push({ label: 'Take off this day', run: () => { const { updates, previous } = dayRemovalWithUndo(task, day); void change(`“${title}” is off this day`, updates, previous) } })
    }
    if (ctx.onDeleteTask && !task.subtasks?.length) more.push({ label: 'Delete', danger: true, run: () => ctx.onDeleteTask?.(task.id) })
  } else if (routine) {
    if (ctx.onCompleteRoutine) more.push({ label: item.completed ? 'Mark not done' : 'Mark done', run: () => ctx.onCompleteRoutine?.(occurrence, !item.completed) })
  } else if (event) {
    if (ctx.onCompleteEvent) more.push({ label: item.completed ? 'Mark not done' : 'Mark done', run: () => ctx.onCompleteEvent?.(event, !item.completed) })
    if (live && ctx.onSkipEvent) more.push({ label: 'Skip this time', run: () => ctx.onSkipEvent?.(event) })
  }

  // The card around it opens, drags and scrolls; a control does only its own job.
  const own = (e: React.SyntheticEvent) => e.stopPropagation()
  return <div className="ca" role="group" aria-label={`Change ${title}`} onClick={own} onPointerDown={own} onMouseDown={own} onTouchStart={own} onKeyDown={own}>
    {assign && ctx.familyMembers.length > 0 && <div className="ca-who"><MultiAssigneeDropdown bare size="sm" showNames members={ctx.familyMembers} selectedIds={[...people]} onSelect={assign}
      label={event ? 'Who’s going?' : routine ? 'Who does this routine?' : 'Who’s doing it?'} triggerLabel={`Assign ${title}`} /></div>}
    {setContext && <ContextPicker showLabel emptyLabel="Area" value={item.context ?? undefined} onChange={setContext} />}
    {live && !event && <div className="ca-defer">
      {task ? <SnoozeButton item={item} label="Defer" after={day} /> : <RoutineMoveButton item={{ ...item, id: `routine-${occurrence}` }} label="Defer" after={day} />}
    </div>}
    <MoreMenu title={title} items={more} />
  </div>
}
