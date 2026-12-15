import { describe, expect, it } from 'vitest'
import type { TimelineItem } from '@/types/timeline'
import { canOrderTodo, moveTodo, orderTodo } from './todoOrder'

const task = (id: string, sortOrder: number | null = null, over: Partial<TimelineItem> = {}) =>
  ({ id: `task-${id}`, type: 'task', title: id, completed: false, originalTask: { id, sortOrder }, ...over }) as unknown as TimelineItem
const routine = { id: 'routine-r', type: 'routine', title: 'r', completed: false } as unknown as TimelineItem
const ids = (l: TimelineItem[]) => l.map((i) => i.title)
const after = (l: TimelineItem[], w: { id: string; sortOrder: number }[]) =>
  orderTodo(l.map((i) => { const n = w.find((x) => `task-${x.id}` === i.id); return n ? { ...i, originalTask: { ...i.originalTask!, sortOrder: n.sortOrder } } : i }))

describe('to-do order', () => {
  it('leaves a list nobody has ordered as it came', () => {
    expect(ids(orderTodo([task('b'), routine, task('a')]))).toEqual(['b', 'r', 'a'])
  })

  it('stays where it was dropped, with every row kept', () => {
    const list = orderTodo([task('a'), task('b'), task('c'), routine])
    const writes = moveTodo(list, 'task-c', 'task-a')
    expect(ids(after(list, writes))).toEqual(['c', 'a', 'b', 'r'])
  })

  it('saves one row once the list has an order', () => {
    const list = orderTodo([task('a', 0), task('b', 1000), task('c', 2000)])
    const writes = moveTodo(list, 'task-a', 'task-b')
    expect(writes).toHaveLength(1)
    expect(ids(after(list, writes))).toEqual(['b', 'a', 'c'])
  })

  it('puts something new after the ones you have placed', () => {
    expect(ids(orderTodo([task('new'), task('b', 1000), task('a', 0)]))).toEqual(['a', 'b', 'new'])
  })

  it('keeps a group’s steps under it, and doesn’t move them alone', () => {
    const step = task('step', null, { isSubtask: true } as Partial<TimelineItem>)
    const list = orderTodo([task('a', 1000), step, task('b', 0)])
    expect(ids(list)).toEqual(['b', 'a', 'step'])
    expect(canOrderTodo(step)).toBe(false)
    expect(canOrderTodo(routine)).toBe(false)
  })
})
