// "Today, trimmed" (spec 2026-10-14): the header sentence, the guided Day session
// (no Plan/Review my day chips), and a pending change card drawn dashed.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, fireEvent, cleanup } from '@testing-library/react'
import { ALL_LAYERS } from '@/lib/domains'
import { render } from '@/test/test-utils'
import { ScheduleActionsProvider } from '@/contexts/ScheduleActionsContext'
import { ConversationWalkContext, type ConversationWalk } from '@/components/canvas/conversationWalk'
import type { ChangeSet } from '@/lib/canvas/changeCard'
import { TodayView } from './TodayView'

const m = vi.hoisted(() => ({
  changeSet: null as ChangeSet | null,
  captures: [] as { id: string; subject: string | null; sourceLabel: string | null; createdAt: Date }[],
  markReviewed: vi.fn(),
  openAssistant: vi.fn(),
  mobile: true,
  discussionRows: [] as unknown[],
}))

vi.mock('@/hooks/useMobile', () => ({ useMobile: () => m.mobile }))
vi.mock('@/hooks/useDiscussionInbox', () => ({ useDiscussionInbox: () => ({ rows: m.discussionRows, unreadCount: 0, waitingCount: 0, loading: false, reload: vi.fn() }) }))
vi.mock('@/hooks/useWeather', () => ({ useWeather: () => ({ weather: null, loading: false, error: 'x', requestLocation: vi.fn() }) }))
vi.mock('@/hooks/useProjects', () => ({ useProjects: () => ({ projects: [], loading: false, addProject: vi.fn(), deleteProject: vi.fn(), updateProject: vi.fn() }) }))
vi.mock('@/hooks/useNotes', () => ({ useNotes: () => ({ notes: [], loading: false, addNote: vi.fn(), updateNote: vi.fn(), deleteNote: vi.fn() }) }))
vi.mock('@/hooks/useSupabaseTasks', () => ({ useSupabaseTasks: () => ({ tasks: [], loading: false, addTask: vi.fn(), updateTask: vi.fn(), deleteTask: vi.fn() }) }))
vi.mock('@/hooks/useFamilyMembers', () => ({ useFamilyMembers: () => ({ members: [], loading: false, error: null, getCurrentUserMember: () => ({ id: 'me', name: 'Scott' }) }) }))
vi.mock('@/hooks/usePinnedItems', () => ({ usePinnedItems: () => ({ isPinned: () => false, pin: vi.fn(), unpin: vi.fn() }) }))
vi.mock('@/components/home/week/useWeekInstances', () => ({ useWeekInstances: () => [] }))
vi.mock('@/hooks/useActionQueue', () => ({ useActionQueue: () => ({ actions: [], loading: false, approveAction: vi.fn(), rejectAction: vi.fn(), pendingCount: 0, refetch: vi.fn() }) }))
vi.mock('@/hooks/useDomain.tsx', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>
  return { ...actual, useDomain: () => ({ currentDomain: 'universal', layers: ALL_LAYERS, setDomain: vi.fn() }) }
})
vi.mock('@/hooks/useUnreviewedCaptures', () => ({
  useUnreviewedCaptures: () => ({ captures: m.captures, loading: false, markReviewed: m.markReviewed, refresh: vi.fn() }),
}))
vi.mock('@/contexts/AssistantLaunchContext', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>
  return { ...actual, useAssistantLauncher: () => ({ openAssistant: m.openAssistant }) }
})
vi.mock('@/contexts/CanvasActivityContext', async (importOriginal) => {
  const actual = await importOriginal() as { useCanvasActivity: () => Record<string, unknown> }
  return { ...actual, useCanvasActivity: () => ({ ...actual.useCanvasActivity(), changeSet: m.changeSet }) }
})

const ctxValue = {
  onToggleTask: vi.fn(), projects: [], contacts: [], familyMembers: [], lists: [],
  parserContext: { projects: [], contacts: [], familyMembers: [] },
  resolverContext: { contacts: [], aliases: [] },
  getRecentTaskForContact: () => null,
}

// Wednesday 14 October 2026.
const DAY = new Date(2026, 9, 14)
const at = (h: number, min = 0) => new Date(2026, 9, 14, h, min)
const untimed = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  id, title, completed: false, createdAt: DAY, updatedAt: DAY, bucket: 'timed' as const, scheduledFor: DAY, isAllDay: true, ...extra,
})

function renderView(props: Record<string, unknown> = {}, walkSink?: (w: ConversationWalk | null) => void) {
  const view = (
    <ScheduleActionsProvider value={ctxValue as never}>
      <TodayView
        tasks={[]} events={[]} routines={[]} dateInstances={[]}
        selectedItemId={null} onSelectItem={vi.fn()} onToggleTask={vi.fn()}
        onCompleteRoutine={vi.fn()} onCompleteEvent={vi.fn()} loading={false}
        viewedDate={DAY} onDateChange={vi.fn()} projects={[]} {...props}
      />
    </ScheduleActionsProvider>
  )
  return render(walkSink ? <ConversationWalkContext.Provider value={walkSink}>{view}</ConversationWalkContext.Provider> : view)
}

const setClock = (d: Date) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(d) }

beforeEach(() => {
  m.changeSet = null
  m.captures = []
  m.markReviewed.mockReset()
  m.openAssistant.mockReset()
  m.mobile = true
  m.discussionRows = []
  setClock(at(10))
})
afterEach(() => { vi.useRealTimers() })

describe('Today, trimmed: the header sentence', () => {
  it('folds in new email captures; following them asks Symphony what came in and marks them read', () => {
    m.captures = [
      { id: 'c1', subject: 'Field trip', sourceLabel: null, createdAt: DAY },
      { id: 'c2', subject: 'Picture day', sourceLabel: null, createdAt: DAY },
    ]
    renderView()
    fireEvent.click(screen.getByRole('button', { name: '2 new from email.' }))
    expect(m.markReviewed).toHaveBeenCalledWith(['c1', 'c2'])
    expect(m.openAssistant).toHaveBeenCalledWith(expect.objectContaining({
      message: 'What came in from email (“Field trip”, “Picture day”)? Tell me what you added and where it landed.',
      autoSend: true, stayOnPage: true,
    }))
  })

  it('an empty day says nothing up there', () => {
    renderView()
    expect(screen.queryByText(/hours open|new from email|^Next: /)).toBeNull()
  })
})

describe('Today, trimmed: removed controls', () => {
  it('has no review button, bulk checkbox, suggestions, duplicate or proposed-order doors', () => {
    renderView({ tasks: [untimed('a', 'Buy Ella a helmet'), untimed('b', 'Buy Ella a helmet')] })
    for (const name of [/review today/i, /review carried-over/i, /select/i, /suggestions/i, /duplicate/i, /suggested order/i, /new from email$/i]) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
    expect(screen.queryByRole('checkbox')).toBeNull()
  })
})

describe('Today, trimmed: no planning walk', () => {
  it('offers nothing to the bar and no Plan/Review my day button in the page', () => {
    for (const hour of [9, 16]) {
      setClock(at(hour))
      const sink = vi.fn()
      renderView({}, sink)
      expect(sink).not.toHaveBeenCalledWith(expect.objectContaining({ label: expect.any(String) }))
      expect(screen.queryByRole('button', { name: 'Plan my day' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Review my day' })).toBeNull()
      cleanup()
    }
  })
})
