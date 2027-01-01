import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ALL_LAYERS } from '@/lib/domains'
import { screen, fireEvent } from '@testing-library/react'
import { render } from '@/test/test-utils'
import { ScheduleActionsProvider } from '@/contexts/ScheduleActionsContext'
import { TodayView } from './TodayView'
import { createMockTask } from '@/test/mocks/factories'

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
const domainMock = vi.hoisted(() => ({ layers: new Set<string>(['work', 'family', 'personal', 'unsorted']) as ReadonlySet<string>, all: vi.fn() }))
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

const day = new Date(2027, 1, 10)
const tasks = [
  createMockTask({ id: 'a', title: 'Pay the plumber', bucket: 'timed', isAllDay: false, scheduledFor: new Date(2027, 1, 10, 9) }),
  createMockTask({ id: 'b', title: 'Return library books', bucket: 'timed', scheduledFor: day, isAllDay: true }),
  createMockTask({ id: 'c', title: 'Fix the sled', bucket: 'timed', isAllDay: false, scheduledFor: new Date(2027, 2, 13, 10) }),
]
function show(over: Partial<Parameters<typeof TodayView>[0]> = {}) {
  domainMock.layers = new Set(ALL_LAYERS)
  const props = { tasks, events: [], routines: [], dateInstances: [], onSelectItem: vi.fn(), onToggleTask: vi.fn(), onCompleteRoutine: vi.fn(), loading: false, viewedDate: day, onDateChange: vi.fn(), ...over }
  render(
    <ScheduleActionsProvider value={{ onToggleTask: vi.fn(), onUpdateTask: vi.fn(), onPushTask: vi.fn(), projects: [], contacts: [], familyMembers: [], lists: [] } as never}>
      <TodayView {...props} />
    </ScheduleActionsProvider>,
  )
  return props
}

describe('Today', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2027, 1, 10, 8)) })
  afterEach(() => vi.useRealTimers())

  it('shows the day’s work, timed and not, and nothing from another day', () => {
    show()
    expect(screen.getByTestId('today-picture')).toBeInTheDocument()
    expect(screen.getAllByText('Pay the plumber').length).toBeGreaterThan(0)
    expect(screen.getByText('Return library books')).toBeInTheDocument()
    expect(screen.queryByText('Fix the sled')).toBeNull()
  })
  it('a tick reaches the page’s own writer', () => {
    const p = show()
    fireEvent.click(screen.getByRole('button', { name: /^(Mark|Complete).*Return library books/ }))
    expect(p.onToggleTask).toHaveBeenCalledWith('b')
  })
  it('says so when the tasks did not load, never that the day is clear', () => {
    show({ tasks: [], tasksLoadFailed: true })
    expect(screen.getByText('Your tasks didn’t load.')).toBeInTheDocument()
  })
  it('narrows to the chosen people', () => {
    show({ tasks: [{ ...tasks[1], assignedTo: 'ana' }, { ...tasks[1], id: 'd', title: 'Call the bank', assignedTo: 'ben' }], selectedAssignees: ['ana'] })
    expect(screen.getByText('Return library books')).toBeInTheDocument()
    expect(screen.queryByText('Call the bank')).toBeNull()
  })
})
