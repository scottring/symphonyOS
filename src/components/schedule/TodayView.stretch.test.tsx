import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ALL_LAYERS } from '@/lib/domains'
import { screen, fireEvent, within } from '@testing-library/react'
import { render } from '@/test/test-utils'
import { ScheduleActionsProvider } from '@/contexts/ScheduleActionsContext'
import { LiveTalkProvider, type LiveTalk } from '@/contexts/LiveTalkContext'
import { TodayView } from './TodayView'
import { createMockTask } from '@/test/mocks/factories'

// A weekend open for talking, on the real page (Scott, 2027-01-01).
const mobile = vi.hoisted(() => ({ value: false }))
vi.mock('@/hooks/useRoutines', () => ({ useRoutines: () => ({ routines: [], activeRoutines: [], getRoutinesForDate: () => [], loading: false }) }))
vi.mock('@/hooks/useMobile', () => ({ useMobile: () => mobile.value }))
vi.mock('@/hooks/useActionableInstances', () => ({
  useActionableInstances: () => ({ setPlanned: vi.fn(async () => true), reschedule: vi.fn(async () => null), getInstancesForRange: vi.fn(async () => []) }),
}))
vi.mock('@/hooks/useWeather', () => ({ useWeather: () => ({ weather: null, loading: false, error: 'x', requestLocation: vi.fn() }) }))
vi.mock('@/hooks/useProjects', () => ({ useProjects: () => ({ projects: [], loading: false, addProject: vi.fn(), deleteProject: vi.fn(), updateProject: vi.fn() }) }))
vi.mock('@/hooks/useNotes', () => ({ useNotes: () => ({ notes: [], loading: false, addNote: vi.fn(), updateNote: vi.fn(), deleteNote: vi.fn() }) }))
vi.mock('@/hooks/useSupabaseTasks', () => ({ useSupabaseTasks: () => ({ tasks: [], loading: false, addTask: vi.fn(), updateTask: vi.fn(), deleteTask: vi.fn() }) }))
vi.mock('@/hooks/usePinnedItems', () => ({ usePinnedItems: () => ({ isPinned: () => false, pin: vi.fn(), unpin: vi.fn() }) }))
vi.mock('@/hooks/useActionQueue', () => ({ useActionQueue: () => ({ actions: [], loading: false, approveAction: vi.fn(), rejectAction: vi.fn(), pendingCount: 0, refetch: vi.fn() }) }))
const domainMock = vi.hoisted(() => ({ layers: new Set<string>() as ReadonlySet<string>, all: vi.fn() }))
vi.mock('@/hooks/useDomain.tsx', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>
  return { ...actual, useDomain: () => ({ currentDomain: 'universal', layers: domainMock.layers, setDomain: vi.fn(), all: domainMock.all }) }
})
const calendarMock = vi.hoisted(() => ({ isConnected: false, error: null as string | null }))
vi.mock('@/hooks/useGoogleCalendar', () => ({
  useGoogleCalendar: () => ({
    isConnected: calendarMock.isConnected, needsReconnect: false, isLoading: false, isFetching: false, events: [], error: calendarMock.error,
    connect: vi.fn(), disconnect: vi.fn(), fetchTodayEvents: vi.fn(), fetchWeekEvents: vi.fn(), fetchEvents: vi.fn(),
    createEvent: vi.fn(), updateEvent: vi.fn(), moveEvent: vi.fn(), deleteEvent: vi.fn(), removeEventLocal: vi.fn(), restoreEventLocal: vi.fn(),
    fetchCalendarList: vi.fn(async () => []), defaultCalendarId: null, setDefaultCalendarId: vi.fn(),
  }),
}))
vi.mock('@/hooks/useTimelineInsert', () => ({
  useTimelineInsert: () => ({ handlePick: vi.fn(), noteComposer: null, closeNoteComposer: vi.fn() }),
}))



const day = new Date(2027, 1, 10)
const task = (id: string, title: string, d: number, h: number) => createMockTask({ id, title, bucket: 'timed', isAllDay: false, scheduledFor: new Date(2027, 1, d, h) })
const tasks = [task('a', 'Fix the sled', 13, 10), task('b', 'Bake bread', 14, 15), task('c', 'Pay the plumber', 10, 9)]
const talk: LiveTalk = { messages: [], busy: false, error: null, send: vi.fn(), fresh: vi.fn(), onSourceClick: vi.fn() }

describe('a weekend open for talking', () => {
  beforeEach(() => { domainMock.layers = new Set(ALL_LAYERS); window.history.replaceState({}, '', '/today?live=1&from=2027-02-12&to=2027-02-14') })
  afterEach(() => window.history.replaceState({}, '', '/'))
  it('reads each day, opens a thing on its own day, and goes back to one day', () => {
    const onSelectItem = vi.fn()
    render(<LiveTalkProvider value={talk}><ScheduleActionsProvider value={{ onToggleTask: vi.fn(), onUpdateTask: vi.fn(), onPushTask: vi.fn(), projects: [], contacts: [], familyMembers: [], lists: [] } as never}>
      <TodayView picture tasks={tasks} events={[]} routines={[]} dateInstances={[]} selectedItemId={null} onSelectItem={onSelectItem} onToggleTask={vi.fn()} onCompleteRoutine={vi.fn()} onCompleteEvent={vi.fn()} loading={false} viewedDate={day} onDateChange={vi.fn()} projects={[]} />
    </ScheduleActionsProvider></LiveTalkProvider>)
    const on = (name: RegExp) => within(screen.getByRole('region', { name }))
    expect(on(/^Saturday/).getByText('Fix the sled')).toBeInTheDocument()
    expect(on(/^Saturday/).queryByText('Bake bread')).toBeNull()
    expect(screen.queryByText('Pay the plumber')).toBeNull()
    fireEvent.click(on(/^Sunday/).getByText('Bake bread'))
    expect(onSelectItem).toHaveBeenCalledWith('task-b')
    expect(window.location.search).toContain('date=2027-02-14')
    fireEvent.click(screen.getByRole('button', { name: 'Day' }))
    expect(window.location.search).toBe('?live=1&date=2027-02-12')
    expect(screen.getByLabelText('The day')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Longer' }))
    expect(screen.getByLabelText('The days')).toBeInTheDocument()
  })
})
