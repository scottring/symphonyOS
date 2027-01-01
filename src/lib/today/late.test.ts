import { describe, expect, it } from 'vitest'
import type { Task } from '@/types/task'
import { lateItems, lateSince, lateWords } from './late'

const fri = new Date(2027, 0, 1, 13)
const day = (m: number, n: number) => new Date(m === 11 ? 2026 : 2027, m, n)
const task = (id: string, over: Partial<Task>) => ({ id, title: id, completed: false, bucket: 'timed', createdAt: day(11, 1), updatedAt: day(11, 1), ...over }) as Task

describe('late work on Today (Scott, 2027-01-01)', () => {
  it('says which day it was for, the done-by date first', () => {
    expect(lateWords({ scheduledFor: day(11, 21) }, fri)).toBe('From Mon, Dec 21')
    expect(lateWords({ scheduledFor: day(11, 31), dueOn: day(11, 16) }, fri)).toBe('Was due Wed, Dec 16')
    expect(lateWords({ dueOn: day(11, 18) }, fri)).toBe('Was due Fri, Dec 18')
  })
  it('is not late today, before its last day, or once it has a day again', () => {
    expect(lateSince({ scheduledFor: fri }, fri)).toBeNull()
    expect(lateSince({ scheduledFor: day(11, 30), endsOn: day(0, 2) }, fri)).toBeNull()
    expect(lateSince({ scheduledFor: day(0, 5), dueOn: day(11, 16) }, fri)).toBeNull()
    expect(lateSince({}, fri)).toBeNull()
  })
  it('lists every age once, newest first, without what the day already holds', () => {
    const listed = task('listed', { scheduledFor: day(11, 31) })
    const items = lateItems({
      overdueTasks: [task('yesterday', { scheduledFor: day(11, 31) }), listed],
      slippedTasks: [task('old', { scheduledFor: day(11, 2) }), task('older', { scheduledFor: day(11, 1) }), task('goal', { scheduledFor: day(11, 1), isGoal: true }), listed],
    }, [{ id: 'task-listed' }])
    expect(items.map((i) => i.id)).toEqual(['task-yesterday', 'task-old', 'task-older'])
  })
})
