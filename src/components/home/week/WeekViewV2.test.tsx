import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, waitFor } from '@/test/test-utils'
import { WeekViewV2 } from './WeekViewV2'
import { createMockRoutine, createMockTask } from '@/test/mocks/factories'
import type { Task } from '@/types/task'
import type { RecurrencePattern } from '@/types/actionable'
import type { CalendarEvent } from '@/hooks/useGoogleCalendar'
import { ALL_LAYERS } from '@/lib/domains'

const toggleResult = { ok: true }
vi.mock('@/hooks/useSupabaseTasks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useSupabaseTasks')>()
  return { ...actual, useSupabaseTasks: () => ({ ...actual.useSupabaseTasks(), toggleTask: async () => toggleResult.ok }) }
})
const instancesMock = vi.hoisted(() => ({ rows: [] as unknown[] }))
vi.mock('@/hooks/useActionableInstances', () => ({
  useActionableInstances: () => ({
    getInstancesForRange: async () => instancesMock.rows,
    markDone: vi.fn(async () => true), undoDone: vi.fn(async () => true), setPlanned: vi.fn(async () => true), reschedule: vi.fn(async () => null),
  }),
}))

const pushAction = vi.fn()
const sunday = new Date(2026, 8, 13) // Sun Sep 13 – Sat Sep 19, 2026
const props = {
  tasks: [] as Task[], events: [] as CalendarEvent[], routines: [], dateInstances: [], weekStart: sunday, layers: ALL_LAYERS,
  onWeekChange: vi.fn(), onSelectItem: vi.fn(), onUpdateTask: vi.fn(), onUpdateEvent: vi.fn(), onUpdateRoutine: vi.fn(), pushAction,
}
const event = (id: string, title: string, start: string, end: string) => ({ id, title, start_time: start, end_time: end }) as unknown as CalendarEvent
const onDay = (name: string) => within(screen.getByRole('listitem', { name }))
const MONDAY = 'Monday, September 14', SATURDAY = 'Saturday, September 19'

describe('Week', () => {
  beforeEach(() => { instancesMock.rows = []; toggleResult.ok = true; vi.clearAllMocks() })

  it('puts each thing on its day', () => {
    render(<WeekViewV2 {...props}
      tasks={[createMockTask({ id: 't', title: 'Call the bank', scheduledFor: new Date(2026, 8, 14, 14, 30), isAllDay: false })]}
      events={[event('pt', 'PT appointment', '2026-09-14T10:00:00', '2026-09-14T11:00:00')]} />)
    expect(screen.getByTestId('week-picture')).toBeInTheDocument()
    expect(onDay(MONDAY).getByText('Call the bank')).toBeInTheDocument()
    expect(onDay(MONDAY).getByText('PT appointment')).toBeInTheDocument()
    expect(onDay(SATURDAY).getByText('Free')).toBeInTheDocument()
  })

  it('follows the people filter for routines', async () => {
    const some = { type: 'weekly', days: ['mon', 'wed'] } as RecurrencePattern
    render(<WeekViewV2 {...props} selectedAssignees={['ana']} routines={[
      createMockRoutine({ id: 'r1', show_on_week: true, name: 'Ana’s piano', assigned_to: 'ana', recurrence_pattern: some }),
      createMockRoutine({ id: 'r2', show_on_week: true, name: 'Ben’s drums', assigned_to: 'ben', recurrence_pattern: some }),
    ]} />)
    expect((await screen.findAllByText('Ana’s piano')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Ben’s drums')).toBeNull()
  })

  it('leaves an untagged routine off the week; shows a tagged one, and one someone gave its day', async () => {
    instancesMock.rows = [{ id: 'i1', user_id: 'u', entity_type: 'routine', entity_id: 'read', date: '2026-09-19', status: 'pending', assignee: null, assigned_to_override: null, progress: null, created_at: '', updated_at: '', deferred_to: null, planned_on: '2026-09-19', completed_at: null, skipped_at: null }]
    const saturday = { type: 'weekly', days: ['sat'] } as RecurrencePattern
    render(<WeekViewV2 {...props} routines={[
      createMockRoutine({ id: 'plants', name: 'Water houseplants', time_of_day: '09:00:00', recurrence_pattern: saturday }),
      createMockRoutine({ id: 'soccer', show_on_week: true, name: 'Soccer practice', time_of_day: '16:00:00', recurrence_pattern: saturday }),
      createMockRoutine({ id: 'read', name: 'Family reading time', time_of_day: '19:00:00', recurrence_pattern: saturday }),
    ]} />)
    expect(await onDay(SATURDAY).findByText('Family reading time')).toBeInTheDocument()
    expect(onDay(SATURDAY).getByText('Soccer practice')).toBeInTheDocument()
    expect(screen.queryByText('Water houseplants')).toBeNull()
  })

  const books = [createMockTask({ id: 'day', title: 'Return library books', scheduledFor: new Date(2026, 8, 14), isAllDay: true })]
  const tick = () => fireEvent.click(screen.getByRole('button', { name: 'Mark Return library books done' }))

  it('a tick can be undone, back to exactly what it was', async () => {
    render(<WeekViewV2 {...props} tasks={books} />)
    tick()
    await waitFor(() => expect(pushAction).toHaveBeenCalledWith('Task completed', expect.any(Function)))
    ;(pushAction.mock.calls[0] as unknown as [string, () => void])[1]()
    expect(props.onUpdateTask).toHaveBeenCalledWith('day', { completed: false })
  })

  it('a tick that did not save offers no undo', async () => {
    toggleResult.ok = false
    render(<WeekViewV2 {...props} tasks={books} />)
    tick()
    await new Promise((r) => setTimeout(r, 20))
    expect(pushAction).not.toHaveBeenCalled()
  })

  // Older links carried ?plan=1 and ?review=1: they opened a planning session
  // that also moved stale tasks. Opening one now only shows the week.
  it('an old planning link writes nothing', async () => {
    window.history.replaceState(null, '', '/week?review=1&plan=1')
    const stale = createMockTask({ id: 'old', title: 'Old idea', bucket: 'inbox', createdAt: new Date(2026, 1, 1) })
    render(<WeekViewV2 {...props} tasks={[stale, ...books]} />)
    await screen.findByTestId('week-picture')
    expect(props.onUpdateTask).not.toHaveBeenCalled()
    window.history.replaceState(null, '', '/')
  })
})
