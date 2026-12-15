// The order of Today's To do list, as drawn. The list mixes tasks dated today
// with this week's undated ones and the day's routines, so the order has to be
// worked out on the rows themselves: your own order first, then anything you
// have never placed, as it came. (Scott, 2026-12-15: to-dos drag.)
import type { TimelineItem } from '@/types/timeline'
import { compareSortOrder, reorderTasksByDrag, type OrderWrite } from './taskOrdering'

const rawId = (id: string) => id.replace(/^task-/, '')

/** A task of its own keeps an order. Routines and a group's steps don't. */
export const canOrderTodo = (item: TimelineItem) => item.type === 'task' && !item.isSubtask && !!item.originalTask

/** Your order, with each group's steps kept under it. */
export function orderTodo(items: TimelineItem[]): TimelineItem[] {
  const blocks: TimelineItem[][] = []
  for (const item of items) {
    if (item.isSubtask && blocks.length) blocks[blocks.length - 1].push(item)
    else blocks.push([item])
  }
  return blocks
    .sort(([a], [b]) => compareSortOrder(a.originalTask?.sortOrder, b.originalTask?.sortOrder))
    .flat()
}

/** What to save when one row is dropped in another's place. */
export function moveTodo(ordered: TimelineItem[], activeId: string, overId: string): OrderWrite[] {
  const rows = ordered.filter(canOrderTodo)
  return reorderTasksByDrag(
    rows.map((r) => rawId(r.id)), rawId(activeId), rawId(overId),
    new Map(rows.map((r) => [rawId(r.id), r.originalTask?.sortOrder ?? null])),
  )
}
