// Which days the real HomeViewContainer reads the calendar for.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, act } from '@/test/test-utils'
import { localYmd } from '@/lib/cadence/config'
import { HomeViewContainer } from './HomeViewContainer'

const s = vi.hoisted(() => {
  const fn = () => () => undefined
  const stub = <T extends object>(base: T) => new Proxy(base, { get: (t, k) => (k in t ? t[k as keyof T] : fn()) }) as T & Record<string, () => void>
  return {
    stub,
    tasks: stub({ tasks: [], loading: false, error: null, userId: 'u1', refetch: async () => undefined }),
    calendar: stub({ isConnected: false, events: [], isLoading: false, isFetching: false, error: null, fetchEvents: async () => undefined }),
    eventNotes: stub({ notes: new Map() }),
    contacts: stub({ contacts: [], contactsMap: new Map() }),
    projects: stub({ projects: [], projectsMap: new Map() }),
    routines: stub({ routines: [], activeRoutines: [], loading: false, getRoutinesForDate: () => [] }),
    instances: stub({}),
    family: stub({ members: [], getCurrentUserMember: () => null }),
    hidden: stub({ isHidden: () => false }),
    mappings: stub({ getDomainForCalendar: () => null }),
    lists: stub({ lists: [], listsByCategory: {} }),
    notes: stub({}),
    undo: stub({ currentAction: null }),
    learning: stub({ aliases: [] }),
    selection: stub({ selection: null }),
    meals: [] as unknown[],
    firstWeek: stub({ signals: null }),
    filtering: stub({ filteredEvents: [], filteredRoutines: [], dateInstances: [] }),
    actions: stub({}),
    gated: stub({}),
  }
})

vi.mock('@/hooks/useSupabaseTasks', () => ({ useSupabaseTasks: () => s.tasks }))
vi.mock('@/hooks/useGoogleCalendar', () => ({ useGoogleCalendar: () => s.calendar, CalendarReconnectError: class extends Error {} }))
vi.mock('@/hooks/useEventNotes', () => ({ useEventNotes: () => s.eventNotes }))
vi.mock('@/hooks/useContacts', () => ({ useContacts: () => s.contacts }))
vi.mock('@/hooks/useProjects', () => ({ useProjects: () => s.projects }))
vi.mock('@/hooks/useRoutines', () => ({ useRoutines: () => s.routines }))
vi.mock('@/hooks/useActionableInstances', () => ({ useActionableInstances: () => s.instances }))
vi.mock('@/hooks/useFamilyMembers', () => ({ useFamilyMembers: () => s.family }))
vi.mock('@/hooks/useHiddenCalendarEvents', () => ({ useHiddenCalendarEvents: () => s.hidden }))
vi.mock('@/hooks/useCalendarDomainMappings', () => ({ useCalendarDomainMappings: () => s.mappings }))
vi.mock('@/contexts/ListsContext', () => ({ useListsContext: () => s.lists }))
vi.mock('@/contexts/NotesContext', () => ({ useNotesContext: () => s.notes }))
vi.mock('@/hooks/useUndo', () => ({ useUndo: () => s.undo }))
vi.mock('@/components/undo/UndoToast', () => ({ UndoToast: () => null }))
vi.mock('@/hooks/useResolutionLearning', () => ({ useResolutionLearning: () => s.learning }))
vi.mock('@/shell/providers/SelectionProvider', () => ({ useSelection: () => s.selection }))
vi.mock('@/shell/providers/MealEventsProvider', () => ({ useMealEventsForDate: () => s.meals }))
vi.mock('@/hooks/useFirstWeekSignals', () => ({ useFirstWeekSignals: () => s.firstWeek }))
vi.mock('@/hooks/useScheduleFiltering', () => ({ useScheduleFiltering: () => s.filtering }))
vi.mock('@/hooks/useScheduleActions', () => ({ useScheduleActions: () => s.actions }))
vi.mock('@/hooks/useGatedTaskActions', () => ({ useGatedTaskActions: () => s.gated }))
vi.mock('@/hooks/useInstancesRealtime', () => ({ useInstancesRealtime: () => undefined }))
vi.mock('@/hooks/useRefreshOnVisible', () => ({ useRefreshOnVisible: () => undefined }))
vi.mock('@/hooks/useDayRollover', () => ({ useDayRollover: () => undefined }))
vi.mock('@/hooks/useConvertTaskToProject', () => ({ useConvertTaskToProject: () => () => undefined }))
vi.mock('@/hooks/useSendTaskToBuy', () => ({ useSendTaskToBuy: () => () => undefined }))
vi.mock('@/components/schedule/FirstWeekCard', () => ({ FirstWeekCard: () => null }))
vi.mock('@/components/capture/PaperPlanFlow', () => ({ PaperPlanFlow: () => null }))
vi.mock('@/components/capture/PageFromPaperFlow', () => ({ PageFromPaperFlow: () => null }))
vi.mock('@/lib/supabase', () => ({ getAuthUser: async () => ({ data: { user: null } }), supabase: {} }))

vi.mock('@/components/home', () => ({ HomeView: () => null }))

describe('HomeViewContainer — several days open for talking', () => {
  const was = { connected: s.calendar.isConnected, fetch: s.calendar.fetchEvents }
  afterEach(() => {
    s.calendar.isConnected = was.connected; s.calendar.fetchEvents = was.fetch
    window.history.replaceState({}, '', '/')
  })
  it('reads the calendar for all of them, and for one day otherwise', async () => {
    const span = async (url: string) => {
      const fetchEvents = vi.fn(async () => undefined)
      s.calendar.isConnected = true; s.calendar.fetchEvents = fetchEvents
      window.history.replaceState({}, '', url)
      const view = render(<HomeViewContainer />)
      await act(async () => {})
      view.unmount()
      return (fetchEvents.mock.calls.at(-1) as unknown as [Date, Date]).map(localYmd)
    }
    expect(await span('/today?live=1&from=2027-02-12&to=2027-02-14')).toEqual(['2027-02-12', '2027-02-15'])
    expect(await span('/today?date=2027-02-13&from=2027-02-12&to=2027-02-14')).toEqual(['2027-02-13', '2027-02-14'])
  })
})
