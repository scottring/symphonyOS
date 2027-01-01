// Does a weekend or custom run on /week survive a reload?
//
// weekStartParam only wrote `start` for the seven-day week, and arrival built
// a weekend from today and never read a custom run back — so a weekend paged
// forward came back as THIS weekend, and a custom run as the full week. This
// renders the real HomeView, moves the range, then renders again from the
// URL it left behind: the same thing a reload does.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@/test/test-utils'
import { HomeView } from './HomeView'
import { ASSIGNEE_FILTER_KEY } from '@/hooks/useAssigneeFilter'
import { ScheduleActionsProvider } from '@/contexts/ScheduleActionsContext'
import { AppShellChromeContext } from '@/contexts/AppShellChromeContext'
import type { ScheduleActionsValue } from '@/contexts/ScheduleActionsContext'
import { ALL_LAYERS } from '@/lib/domains'
import type { CalendarEvent } from '@/hooks/useGoogleCalendar'

vi.mock('@/hooks/useDayPlan', () => ({
  useDayPlan: () => ({
    loading: false, error: false,
    plan: {
      toPlan: [], carried: [], scheduled: [], available: [], week: [], month: [],
      counts: { scheduled: 0, available: 0 }, offMainTaskIds: new Set(), offMainRoutineItemIds: new Set(), plannedExtraTasks: [],
    },
  }),
}))
vi.mock('@/hooks/useActionableInstances', () => ({
  useActionableInstances: () => ({
    getInstancesForRange: async () => [],
    markDone: vi.fn(async () => true), undoDone: vi.fn(async () => true),
    setPlanned: vi.fn(async () => true), reschedule: vi.fn(async () => null),
  }),
}))

// Wednesday Sep 23 2026: "this weekend" is Sep 26–27.
const WEDNESDAY = new Date(2026, 8, 23, 9, 0)

const baseProps = {
  tasks: [],
  userId: 'u1',
  events: [] as CalendarEvent[],
  routines: [],
  allActiveRoutines: [],
  projects: [],
  dateInstances: [],
  selectedItemId: null,
  onSelectItem: vi.fn(),
  loading: false,
  viewedDate: WEDNESDAY,
  onDateChange: vi.fn(),
  layers: ALL_LAYERS,
}

const ctx = { onUpdateTask: vi.fn(async () => true) } as unknown as ScheduleActionsValue

/** Render /week at `url` — a first load or a reload, as far as HomeView can tell. */
const load = (url: string, fixedView: 'week' | undefined = url.startsWith('/week') ? 'week' : undefined) => {
  window.history.replaceState(null, '', url)
  return render(
    <AppShellChromeContext.Provider value={{ chatOpen: false, onChatOpenChange: vi.fn() }}>
      <ScheduleActionsProvider value={ctx}>
        <HomeView {...baseProps} fixedView={fixedView} />
      </ScheduleActionsProvider>
    </AppShellChromeContext.Provider>,
  )
}
const reload = (view: ReturnType<typeof load>) => {
  const url = window.location.pathname + window.location.search
  view.unmount()
  return load(url)
}

describe('/week restores the run it was showing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(WEDNESDAY)
  })
  afterEach(() => {
    vi.useRealTimers()
    window.history.replaceState(null, '', '/')
  })

  // The week loads on its own, so each page is waited for.
  const title = (words: string) => screen.findByText((_, el) => el?.tagName === 'H1' && (el.textContent ?? '').includes(words))

  it('a weekend paged forward reopens on the days paged to, not this weekend', async () => {
    const view = load('/week?range=weekend')
    expect(await title('Week of 26 September')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
    expect(await title('Week of 28 September')).toBeInTheDocument()
    reload(view)
    expect(await title('Week of 28 September')).toBeInTheDocument()
  })

  it('a later weekend, or a run from Thursday, opens as itself', async () => {
    const view = load('/week?range=weekend&start=2026-10-03&days=2')
    expect(await title('Week of 3 October')).toBeInTheDocument()
    view.unmount()
    load('/week?range=custom&start=2026-10-01&days=7')
    expect(await title('Week of 1 October')).toBeInTheDocument()
  })

  it('start alone still opens the calendar week', async () => {
    load('/week?start=2026-10-01')
    expect(await title('Week of 27 September')).toBeInTheDocument()
  })

  // 2027-01-01: each of these used to bring back an older page.
  it('no saved setting, link or people filter brings an older page back', async () => {
    localStorage.setItem('symphony-today-look', 'classic')
    localStorage.setItem('symphony-week-v2', 'off')
    localStorage.setItem('symphony-plan-v2', 'off')
    localStorage.setItem(ASSIGNEE_FILTER_KEY, JSON.stringify(['ana', 'ben']))
    for (const url of ['/week', '/week?plan=v1', '/week?plan=1', '/week?review=1']) {
      const view = load(url)
      expect(await screen.findByTestId('week-picture')).toBeInTheDocument()
      view.unmount()
    }
    for (const url of ['/today', '/today?plan=v1', '/today?plan=1', '/today?view=alongside']) {
      const view = load(url)
      expect(await screen.findByTestId('today-picture')).toBeInTheDocument()
      view.unmount()
    }
    localStorage.clear()
  })
})
