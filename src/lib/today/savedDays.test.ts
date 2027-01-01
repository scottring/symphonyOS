import { describe, expect, it, vi } from 'vitest'
import type { ActionableInstance, Routine } from '@/types/actionable'
import type { Task } from '@/types/task'
import type { CalendarEvent } from '@/hooks/useGoogleCalendar'
import { ALL_LAYERS } from '@/lib/domains'
import { savedDays } from './savedDays'
import type { TodayDataInput } from './types'

const event = (id: string, title: string, d: number, h: number) => ({ id, google_event_id: id, title, start_time: new Date(2027, 1, d, h).toISOString(), end_time: new Date(2027, 1, d, h + 1).toISOString() }) as unknown as CalendarEvent
const task = (id: string, title: string, over: Partial<Task>) => ({ id, title, completed: false, bucket: 'timed', isAllDay: true, context: 'family', createdAt: new Date(2027, 1, 1), updatedAt: new Date(2027, 1, 1), ...over }) as Task
const walk = { id: 'r1', name: 'Walk the dog', time_of_day: '08:00:00', recurrence_pattern: { type: 'daily' }, context: 'family', visibility: 'active', show_on_timeline: true } as unknown as Routine
const base = {
  tasks: [task('t1', 'Cabin', { scheduledFor: new Date(2027, 1, 13), endsOn: new Date(2027, 1, 14) })],
  events: [event('a', 'Skating', 13, 10), event('b', 'Recital', 14, 15), event('c', 'Dinner: Soup', 14, 18)],
  routines: [], dateInstances: [], viewedDate: new Date(2027, 1, 1), selectedAssignee: [], hideRoutines: false, layers: new Set(ALL_LAYERS), weekStart: new Date(2027, 1, 7),
} as unknown as TodayDataInput
const go = (instances: Partial<ActionableInstance>[] = []) => savedDays({ days: ['2027-02-12', '2027-02-13', '2027-02-14'], base, instances: instances as ActionableInstance[], allRoutines: [walk], routinesOn: () => [walk], dinners: new Map([['2027-02-13', { title: 'Tacos' }]]) })
const titles = (d: { items: readonly { title: string; type: string }[] }, type: string) => d.items.filter((i) => i.type === type).map((i) => i.title)

describe('savedDays', () => {
  it('puts each thing on its own day, and a trip on all of its days', () => {
    const [fri, sat, sun] = go()
    expect(titles(fri, 'event')).toEqual([])
    expect(titles(sat, 'event')).toEqual(['Skating'])
    expect(titles(sun, 'event')).toContain('Recital')
    expect([fri, sat, sun].map((d) => d.todo.map((t) => t.title))).toEqual([[], ['Cabin'], ['Cabin']])
    expect([fri, sat, sun].map((d) => titles(d, 'routine').length)).toEqual([1, 1, 1])
    expect([fri.dinner, sat.dinner, sun.dinner]).toEqual([null, 'Tacos', 'Soup'])
  })
  it('a skip on one day leaves the others alone', () => {
    const [fri, sat, sun] = go([
      { id: 'i1', entity_type: 'routine', entity_id: 'r1', date: '2027-02-13', status: 'skipped', deferred_to: null },
      { id: 'i2', entity_type: 'calendar_event', entity_id: 'a', date: '2027-02-13', status: 'skipped', deferred_to: null },
    ])
    expect([fri, sat, sun].map((d) => titles(d, 'routine').length)).toEqual([1, 0, 1])
    expect(titles(sat, 'event')).toEqual([])
  })
  it('each to-do stands on one day: late work on today alone, the rest where it is due', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2027, 1, 12, 9))
    try {
      const undated = { bucket: 'week', scheduledFor: undefined } as Partial<Task>
      const tasks = [
        task('late', 'Answer the piano teacher', { ...undated, dueOn: new Date(2027, 1, 2) }),
        task('slipped', 'Return the cake stand', { scheduledFor: new Date(2027, 1, 1) }),
        task('sun', 'Sign the form', { ...undated, dueOn: new Date(2027, 1, 14) }),
        task('mon', 'Pay for camp', { ...undated, dueOn: new Date(2027, 1, 15) }),
        task('sat', 'Buy skates', { scheduledFor: new Date(2027, 1, 13), dueOn: new Date(2027, 1, 14) }),
      ]
      const days = savedDays({ days: ['2027-02-12', '2027-02-13', '2027-02-14'], base: { ...base, tasks }, instances: [], allRoutines: [], routinesOn: () => [], dinners: new Map() })
      expect(days.map((d) => d.todo.map((t) => t.title).sort())).toEqual([['Answer the piano teacher', 'Pay for camp', 'Return the cake stand'], ['Buy skates'], ['Sign the form']])
    } finally { vi.useRealTimers() }
  })
})
