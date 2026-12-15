// Today's To do list. Drag a row to put it where you want it (Scott,
// 2026-12-15); the order is saved on the tasks, so every screen shows it.
// Grab a row anywhere with the mouse; hold it on a touch screen; or use the
// grip with the keyboard (Space, arrows, Space).
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { TaskCheckbox } from '@/components/schedule/TaskCheckbox'
import { displayTitle } from '@/lib/today/displayTitle'
import type { FamilyMember } from '@/types/family'
import type { TimelineItem } from '@/types/timeline'

interface TodoListProps {
  items: TimelineItem[]
  peopleOf: (item: TimelineItem) => FamilyMember[]
  onSelect: (id: string) => void
  onToggleDone: (item: TimelineItem) => void
  /** Rows that keep an order of their own. Routines don't: they follow the tasks. */
  canMove?: (item: TimelineItem) => boolean
  /** A row was dropped in another row's place. */
  onMove?: (activeId: string, overId: string) => void
}

function Row({ item, movable, peopleOf, onSelect, onToggleDone }: Omit<TodoListProps, 'items' | 'canMove' | 'onMove'> & { item: TimelineItem; movable: boolean }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: !movable })
  const title = displayTitle(item.title)
  const people = peopleOf(item)
  const { onKeyDown, ...pointer } = listeners ?? {}
  return (
    <li ref={setNodeRef} {...pointer} style={{ transform: CSS.Translate.toString(transform), transition }}
      className={[item.completed && 'is-done', movable && 'is-movable', isDragging && 'is-dragging'].filter(Boolean).join(' ')}>
      <TaskCheckbox shape="circle" completed={item.completed} onToggleComplete={() => onToggleDone(item)} onToggleWaiting={() => {}}
        label={item.completed ? `Mark ${title} not done` : `Mark ${title} done`} />
      <button type="button" className="tp-todo-open" onClick={() => onSelect(item.id)}>
        <span className="tp-todo-title">{title}</span>
        {(people.length > 0 || item.goalLabel) && (
          <span className="tp-todo-sub">
            {people.map((m) => m.name.split(' ')[0]).join(' and ')}
            {people.length > 0 && item.goalLabel ? ' · ' : ''}
            {item.goalLabel}
          </span>
        )}
      </button>
      {movable && (
        <button type="button" ref={setActivatorNodeRef} className="tp-todo-grip" {...attributes} onKeyDown={onKeyDown as React.KeyboardEventHandler}
          aria-label={`Move ${title}`} title="Drag to reorder">
          <GripVertical size={18} aria-hidden="true" />
        </button>
      )}
    </li>
  )
}

export function TodoList({ items, canMove, onMove, ...row }: TodoListProps) {
  const sensors = useSensors(
    // A few pixels first, so a click still opens and a tick still ticks.
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const movable = onMove && canMove ? items.filter(canMove) : []
  const ids = movable.map((i) => i.id)
  const words = (id: unknown) => displayTitle(items.find((i) => i.id === id)?.title ?? '')
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) onMove?.(String(active.id), String(over.id))
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}
      accessibility={{ announcements: {
        onDragStart: ({ active }) => `Picked up ${words(active.id)}.`,
        onDragOver: ({ active, over }) => over ? `${words(active.id)} is at place ${ids.indexOf(String(over.id)) + 1} of ${ids.length}.` : undefined,
        onDragEnd: ({ active, over }) => over ? `${words(active.id)} is now at place ${ids.indexOf(String(over.id)) + 1} of ${ids.length}.` : undefined,
        onDragCancel: ({ active }) => `${words(active.id)} went back.`,
      } }}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul className="tp-todo">
          {items.map((item) => <Row key={item.id} item={item} movable={ids.length > 1 && ids.includes(item.id)} {...row} />)}
        </ul>
      </SortableContext>
    </DndContext>
  )
}
