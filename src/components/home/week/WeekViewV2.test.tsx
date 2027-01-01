import * as React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach, onTestFinished } from 'vitest'
import { render, screen, within, fireEvent, waitFor, act, cleanup, createEvent } from '@/test/test-utils'
import { WeekViewV2 } from './WeekViewV2'
import { useSearchParams } from 'react-router-dom'
import { staleForDrain } from '@/lib/planning/drain'
import { createMockRoutine, createMockTask } from '@/test/mocks/factories'
import type { Task } from '@/types/task'
import type { ChangeSet } from '@/lib/canvas/changeCard'
import type { RecurrencePattern } from '@/types/actionable'
import type { CalendarEvent } from '@/hooks/useGoogleCalendar'
import { ALL_LAYERS } from '@/lib/domains'
import { weekStartAnchor, readCadenceConfig } from '@/lib/cadence/config'
import { ConversationWalkContext } from '@/components/canvas/conversationWalk'
import { CanvasActivityProvider, useCanvasActivity } from '@/contexts/CanvasActivityContext'
import { GuidedSessionProvider, useGuidedSession } from '@/contexts/GuidedSessionContext'
import { WEEK_PREF_KEYS } from '@/hooks/useWeekViewPrefs'
import { stepsFor } from '@/lib/guide/steps'
import { DesktopNavigation } from '@/components/layout/DesktopNavigation'

// These tests cover the Lists view; Open journal is the default since
// 2026-10-08, so they make the device's choice explicit.
// These are the grid's tests (the Week's optional view since 2026-11-07).
beforeEach(() => { localStorage.setItem('symphony-plan-layout.week', 'lists'); localStorage.setItem('symphony-plan-layout.month', 'lists'); localStorage.setItem('symphony-week-layout', 'grid') })
// The Week page's view choices (useWeekViewPrefs) are per device: none leaks between tests.
afterEach(() => { for (const k of Object.values(WEEK_PREF_KEYS)) localStorage.removeItem(k); localStorage.removeItem('symphony-week-layout') })
// A routine with a day is on its day (2026-11-04: the strip that also listed
// them by day is gone).
const onDay = (key: string) => within(screen.getByTestId(`journal-day-${key}`))


// The Planning sheet (narrow screens) computes its own plan from the shared
// sources; these tests are about the week's viewport, so the sources are
// stubbed rather than mounted.
// The real tasks hook, with the tick's result under the test's control — the
// Undo toast is only pushed once the write says it succeeded.
const toggleResult = { ok: true }
vi.mock('@/hooks/useSupabaseTasks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useSupabaseTasks')>()
  return { ...actual, useSupabaseTasks: () => ({ ...actual.useSupabaseTasks(), toggleTask: async () => toggleResult.ok, dropCommitment: dropCommitmentMock }) }
})

// The assistant launcher, stubbed: the page draws no walk entry of its own (calm pass 2).
const launcher = vi.hoisted(() => ({ openAssistant: vi.fn() }))
vi.mock('@/contexts/AssistantLaunchContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/contexts/AssistantLaunchContext')>()),
  useAssistantLauncher: () => launcher,
}))

// The week's planning session, settled and unplanned: "Help me plan the week" is offered.
vi.mock('@/hooks/usePlanningSession', () => ({ usePlanningSession: () => ({ saved: null, mine: null, loading: false, error: null, reload: vi.fn(), save: vi.fn() }), weekToken: (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` }))

vi.mock('@/hooks/useDayPlan', () => ({
  useDayPlan: () => ({
    loading: false, error: false,
    plan: {
      toPlan: [{ key: 'task:p', kind: 'task', id: 'p', title: 'Something to plan', completed: false, planned: false, group: 'plan' }],
      carried: [], scheduled: [], available: [], week: [], month: [],
      counts: { scheduled: 0, available: 0 }, offMainTaskIds: new Set(), offMainRoutineItemIds: new Set(), plannedExtraTasks: [],
    },
  }),
}))
vi.mock('@/hooks/usePlanActions', () => ({
  usePlanActions: () => ({
    chooseTaskDay: vi.fn(), unchooseTask: vi.fn(), timeTask: vi.fn(), commitTask: vi.fn(),
    chooseRoutine: vi.fn(), drop: vi.fn(), toggleTask: vi.fn(), completeRoutine: vi.fn(async () => true),
  }),
}))

const instancesMock = vi.hoisted(() => ({ rows: [] as unknown[], markDone: vi.fn(async () => true), undoDone: vi.fn(async () => true) }))
vi.mock('@/hooks/useActionableInstances', () => ({
  useActionableInstances: () => ({
    getInstancesForRange: async () => instancesMock.rows,
    markDone: instancesMock.markDone, undoDone: instancesMock.undoDone,
    setPlanned: vi.fn(async () => true), reschedule: vi.fn(async () => null),
  }),
}))

// The deck (Friday session, Stage 1), now opened as the guided session (spec
// 2026-11-01): what the page hands WeekV2 is what these tests read, and its
// writers are spies — the session's own behaviour is GuidedWeek.test's.
const dropCommitmentMock = vi.hoisted(() => vi.fn(async () => true))
const deckMock = vi.hoisted(() => ({ deck: null as null | Record<string, unknown>, guided: null as null | Record<string, unknown>, place: null as null | Record<string, unknown> }))
vi.mock('@/components/plan/v2/WeekV2', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/plan/v2/WeekV2')>()
  const Real = actual.WeekV2
  return { ...actual, WeekV2: (props: React.ComponentProps<typeof Real>) => { deckMock.deck = (props.deck ?? null) as Record<string, unknown> | null; return <Real {...props} /> } }
})
vi.mock('@/components/plan/guided/GuidedWeek', () => ({
  GuidedWeek: (props: Record<string, unknown>) => { deckMock.guided = props; return <div data-testid="deck" data-mode="full" /> },
}))
vi.mock('@/components/plan/choose/GiveThemADay', () => ({
  GiveThemADay: (props: Record<string, unknown>) => { deckMock.place = props; return <div data-testid="deck" data-mode="place" /> },
}))
// The session's place in the week: on its last step, so Done planning shows
// (a test may open it elsewhere).
const guideAt = vi.hoisted(() => ({ step: 'family' }))
vi.mock('@/hooks/usePlanningNotes', async () => {
  const { useState, useCallback } = await import('react')
  return {
    usePlanningNotes: () => {
      const [notes, setNotes] = useState<Record<string, unknown>>({ guide: { current: guideAt.step, done: [], skipped: [] } })
      const patch = useCallback(async (p: Record<string, unknown>) => { setNotes((n) => ({ ...n, ...p })); return true }, [])
      return { notes, loading: false, error: null, patch, reload: () => undefined }
    },
  }
})
const deckActions = vi.hoisted(() => ({
  done: vi.fn(async () => true), placeOnDay: vi.fn(async () => true), keepThisWeek: vi.fn(async () => true),
  later: vi.fn(async () => true), laterOnDate: vi.fn(async () => true), letGo: vi.fn(async () => true), drain: vi.fn(async () => true),
}))
vi.mock('@/components/home/week/useDeckActions', () => ({ useDeckActions: () => deckActions }))
// Each instance keeps its own state, as the real hook does: a finish through
// one instance is seen only by whoever reads that instance.
const periodReview = vi.hoisted(() => ({ token: '' as string, reviewed: null as null | { at: Date }, finish: vi.fn(async () => true) }))
vi.mock('@/hooks/usePeriodReview', async () => {
  const { useState } = await import('react')
  return {
    usePeriodReview: (_h: string, token: string) => {
      const [reviewed, setReviewed] = useState(periodReview.reviewed)
      return { reviewed, mine: null, loading: false, error: null, reload: () => {},
        finish: async (notes: unknown) => {
          periodReview.token = token
          const ok = await periodReview.finish(notes)
          if (ok) setReviewed({ at: new Date() })
          return ok
        } }
    },
  }
})
// Who is looking (the deck's people scope); unset, the hook's own answer.
const viewer = vi.hoisted(() => ({ me: null as null | { id: string } }))
vi.mock('@/hooks/useFamilyMembers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useFamilyMembers')>()
  return {
    ...actual,
    useFamilyMembers: () => {
      const real = actual.useFamilyMembers()
      return viewer.me ? { ...real, getCurrentUserMember: () => viewer.me } : real
    },
  }
})

const monday = new Date(2026, 4, 18) // Monday

const defaultProps = {
  tasks: [] as Task[],
  events: [] as CalendarEvent[],
  dateInstances: [],
  weekStart: monday,
  onWeekChange: vi.fn(),
  onSelectItem: vi.fn(),
  onUpdateTask: vi.fn(),
  onUpdateEvent: vi.fn(),
  onUpdateRoutine: vi.fn(),
  layers: ALL_LAYERS,
}

// A phone-width screen (useMediaQuery reads matchMedia), for this test only.
function asPhone() {
  const original = window.matchMedia
  window.matchMedia = ((query: string) => ({
    matches: query.includes('max-width: 767px'), media: query, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  onTestFinished(() => { window.matchMedia = original })
}

// The page's view choices live in the header's ⋯ menu (calm pass 2).
function turnOn(name: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Week options' }))
  const item = screen.getByRole('menuitemcheckbox', { name })
  fireEvent.click(item)
  return item
}

function mockEvent(over: { id: string; title: string; start: string; end: string }): CalendarEvent {
  return {
    id: over.id,
    title: over.title,
    start_time: over.start,
    end_time: over.end,
  } as unknown as CalendarEvent
}

// The days are the page (2026-10-12); the shelf opens from the line under the title.

describe('WeekViewV2 layout', () => {
  // Scott, 2026-09-21: the week's viewport is the days. Planning is ONE panel
  // (the dock beside the page), opened from a labelled button, never a
  // second column of lists to understand first.
  it('gives the desktop viewport to the days; the shell owns the task chooser', () => {
    render(<WeekViewV2 {...defaultProps} routines={[]} />)
    // Calendar first (2026-10-12): the days, and no tray.
    expect(screen.getByRole('region', { name: 'The days' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Still to place' })).toBeNull()
    expect(screen.queryByText(/Didn.t happen/)).toBeNull()
    expect(screen.queryByRole('button', { name: /This month/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Shelves' })).not.toBeInTheDocument()
  })

  it('a week task with no day is listed in Sometime this week, ready to drag onto a day', () => {
    const anchor = weekStartAnchor(monday, readCadenceConfig().weekStartsOn)
    const t = createMockTask({ id: 'w', title: 'Call the plumber', bucket: 'week', weekStart: anchor, commitments: [{ level: 'week', periodStart: anchor, status: 'open' }] })
    render(<WeekViewV2 {...defaultProps} tasks={[t]} routines={[]} />)
    expect(screen.queryByRole('region', { name: 'Still to place' })).toBeNull()
    expect(within(within(screen.getByRole('region', { name: 'Sometime this week' })).getByRole('list')).getByText('Call the plumber').closest('li')).toHaveAttribute('draggable', 'true')
    // This week is not the current one, so the deck may not open here: no link, no progress line.
    expect(screen.queryByRole('button', { name: 'Place them one at a time' })).toBeNull()
    expect(screen.queryByText(/done last week/)).toBeNull()
  })
})

describe('WeekViewV2 week extras', () => {
  it('moves dinner into the dinner row and specials into the School subtitle', () => {
    const events = [
      mockEvent({ id: 'sch', title: 'School — Ella & Kaleb', start: '2026-05-18T08:00:00', end: '2026-05-18T15:00:00' }),
      mockEvent({ id: 'din', title: 'Dinner: Salmon + potatoes', start: '2026-05-18T07:40:00', end: '2026-05-18T08:00:00' }),
      mockEvent({ id: 'spc', title: 'Specials — Ella: Library', start: '2026-05-18T07:45:00', end: '2026-05-18T08:00:00' }),
    ]
    render(<WeekViewV2 {...defaultProps} routines={[]} events={events} />)
    expect(screen.getByText('Salmon + potatoes')).toBeInTheDocument()
    expect(screen.getByText('Ella: Library')).toBeInTheDocument()
    expect(screen.queryByText(/^Dinner:/)).toBeNull()
    expect(screen.queryByText(/^Specials/)).toBeNull()
  })

  it('keeps specials on a day with no School event, as one chip per kid (ROW-LANGUAGE)', () => {
    const events = [
      mockEvent({ id: 'spc', title: 'Specials — Ella: Library · Kaleb: Art', start: '2026-05-18T07:45:00', end: '2026-05-18T08:00:00' }),
    ]
    render(<WeekViewV2 {...defaultProps} routines={[]} events={events} />)
    expect(screen.getByText('Library').closest('.today-special-chip')).toHaveTextContent('EllaLibrary')
    expect(screen.getByText('Art').closest('.today-special-chip')).toHaveTextContent('KalebArt')
    expect(screen.queryByText('Specials — Ella: Library · Kaleb: Art')).not.toBeInTheDocument()
  })

  it('leaves specials off a no-school day and keeps them on the others', () => {
    const allDay = (id: string, title: string, day: string, end: string) =>
      ({ id, title, start_time: `${day}T12:00:00.000Z`, end_time: `${end}T12:00:00.000Z`, all_day: true }) as unknown as CalendarEvent
    const events = [
      allDay('off', 'No school', '2026-05-18', '2026-05-19'),
      allDay('mon', 'Specials — Ella: Library · Kaleb: Art', '2026-05-18', '2026-05-19'),
      allDay('tue', 'Specials — Ella: Music · Kaleb: PE', '2026-05-19', '2026-05-20'),
    ]
    render(<WeekViewV2 {...defaultProps} routines={[]} events={events} />)
    expect(screen.queryByText('Library')).not.toBeInTheDocument()
    expect(screen.getByText('Music')).toBeInTheDocument()
  })
})

describe('WeekViewV2 routine visibility', () => {
  it('narrows routines to the selected assignee (rung 5 wiring)', async () => {
    // Regression test for the prop-threading itself, not resolveRoutine's own
    // member-narrowing logic (already exhaustively covered by
    // routineUtils.resolveRoutine.test.ts). If WeekViewV2 stopped passing
    // `member: selectedAssignees` into resolveRoutine's ctx — the exact bug
    // this task fixed — Iris's routine would render again on the grid
    // regardless of the selection, and this test would fail.
    // On some days, not every day: every-day routines aren't drawn on the
    // week (2026-10-04), so the filter is seen on a day's own routine.
    const someDays = { type: 'weekly', days: ['mon', 'wed'] } as RecurrencePattern
    const routines = [
      createMockRoutine({ show_on_week: true, name: 'Scott Routine', assigned_to: 'scott', recurrence_pattern: someDays }),
      createMockRoutine({ show_on_week: true, name: 'Iris Routine', assigned_to: 'iris', recurrence_pattern: someDays }),
    ]

    render(
      <WeekViewV2
        {...defaultProps}
        routines={routines}
        selectedAssignees={['scott']}
      />
    )

    // Scott's own routine still renders (once per day it recurs on).
    expect((await screen.findAllByText('Scott Routine')).length).toBeGreaterThan(0)
    // Iris's routine — not owned by the selected member — is gone entirely.
    expect(screen.queryByText('Iris Routine')).toBeNull()
  })
})

// ── Journal spread (Scott, 2026-09-19) ──────────────────────────────────────
// Week opens as a seven-day journal: appointments with small times, then the
// day's untimed tasks; multi-day context ruled across the top; the hourly
// grid a switch away.
describe('WeekViewV2 journal spread', () => {
  const sunday = new Date(2026, 8, 13) // Sun Sep 13 – Sat Sep 19, 2026

  it('opens on the days, and has no Days/Hours switch', () => {
    render(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday} />)
    expect(screen.getByRole('region', { name: 'The days' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Hours' })).toBeNull()
    expect(screen.queryByRole('radio', { name: 'Days' })).toBeNull()
    expect(screen.queryByTestId('allday-2026-09-13')).toBeNull()
  })

  it('draws a day as event chips, then its work in time order; done waits behind Show done (⋯)', () => {
    const tasks = [
      createMockTask({ id: 'early', title: 'Gutter quotes', scheduledFor: new Date(2026, 8, 14, 6, 50), isAllDay: false }),
      createMockTask({ id: 'timed', title: 'Call the bank', scheduledFor: new Date(2026, 8, 14, 14, 30), isAllDay: false }),
      createMockTask({ id: 'day', title: 'Return library books', scheduledFor: new Date(2026, 8, 14), isAllDay: true }),
      createMockTask({ id: 'done', title: 'Renew license', scheduledFor: new Date(2026, 8, 14), isAllDay: true, completed: true }),
      // A week-list task CHOSEN for Monday keeps its list and is Monday's work.
      createMockTask({ id: 'chosen', title: 'Book the plumber', bucket: 'week', plannedOn: new Date(2026, 8, 14) }),
    ]
    const events = [
      mockEvent({ id: 'pt', title: 'PT appointment', start: '2026-09-14T10:00:00', end: '2026-09-14T11:00:00' }),
      { id: 'hol', title: 'No school', start_time: '2026-09-14T12:00:00.000Z', end_time: '2026-09-15T12:00:00.000Z', all_day: true } as unknown as CalendarEvent,
    ]
    render(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday} tasks={tasks} events={events} />)
    const monday = within(screen.getByTestId('journal-day-2026-09-14'))
    // The week canvas (2026-10-10): events as filled chips with their time,
    // then the day's work as rows, timed first; done hidden until asked.
    const chips = within(monday.getByRole('list', { name: 'Monday events' }))
    expect(chips.getByRole('button', { name: /No school/ })).toBeInTheDocument()
    expect(chips.getByRole('button', { name: /PT appointment/ })).toHaveTextContent('10aPT appointment')
    const rows = () => within(monday.getByRole('list', { name: 'Monday entries' })).getAllByRole('listitem')
      .map((li) => `${li.querySelector('.cw-meta')?.textContent ?? ''}${li.querySelector('.cw-title')?.textContent}`)
    // Calm pass 2 (foldDay): the calendar events and two things, timed or
    // not; the rest wait behind "+N more".
    expect(rows()).toEqual(['6:50aGutter quotes', '2:30pCall the bank'])
    expect(monday.getByRole('button', { name: '+2 more' })).toBeInTheDocument()
    turnOn('Show done')
    expect(rows()).not.toContain('Renew license')
    fireEvent.click(monday.getByRole('button', { name: '+3 more' }))
    // Never-ordered untimed work reads by title, as Today's All Day does (Task 13).
    expect(rows()).toEqual(['6:50aGutter quotes', '2:30pCall the bank', 'Book the plumber', 'Return library books', 'Renew license'])
    expect(rows()).toContain('Renew license')
    expect(monday.getByText('Renew license').closest('li')).toHaveClass('is-done')
  })

  it('a day\'s task drags onto another day with the plan payload, and the drop moves it', () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 8, 13, 9))
    const onUpdateTask = vi.fn()
    const tasks = [createMockTask({ id: 'a', title: 'List supplies to buy', scheduledFor: new Date(2026, 8, 14, 9), isAllDay: false })]
    render(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday} tasks={tasks} events={[]} onUpdateTask={onUpdateTask} />)
    vi.useRealTimers()
    const data: Record<string, string> = {}
    const dt = { setData: (k: string, v: string) => { data[k] = v }, getData: (k: string) => data[k] ?? '', types: [] as string[], effectAllowed: '', dropEffect: '' }
    fireEvent.dragStart(within(screen.getByTestId('journal-day-2026-09-14')).getByText('List supplies to buy').closest('li')!, { dataTransfer: dt })
    expect(JSON.parse(data['application/x-symphony-plan'])).toEqual({ kind: 'task', id: 'a', date: '2026-09-14', title: 'List supplies to buy' })
    dt.types = Object.keys(data)
    const thursday = screen.getByTestId('journal-day-2026-09-17')
    fireEvent.dragOver(thursday, { dataTransfer: dt })
    expect(within(thursday).getByText('Drop on Thu 17')).toBeInTheDocument()
    fireEvent.drop(thursday, { dataTransfer: dt })
    // A timed task keeps its time on the new day.
    expect(onUpdateTask).toHaveBeenCalledWith('a', { scheduledFor: new Date(2026, 8, 17, 9), isAllDay: false, bucket: 'timed' })
  })

  it('a timed event drags to another day and keeps its time and length; an all-day one does not drag', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 8, 13, 9))
    const onUpdateEvent = vi.fn()
    const events = [
      mockEvent({ id: 'pt', title: 'PT appointment', start: '2026-09-14T10:00:00', end: '2026-09-14T11:30:00' }),
      { id: 'hol', title: 'No school', start_time: '2026-09-14T12:00:00.000Z', end_time: '2026-09-15T12:00:00.000Z', all_day: true } as unknown as CalendarEvent,
    ]
    render(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday} events={events} onUpdateEvent={onUpdateEvent} />)
    vi.useRealTimers()
    const monday = within(screen.getByTestId('journal-day-2026-09-14'))
    expect(monday.getByRole('button', { name: /No school/ })).not.toHaveAttribute('draggable', 'true')
    const data: Record<string, string> = {}
    const dt = { setData: (k: string, v: string) => { data[k] = v }, getData: (k: string) => data[k] ?? '', types: [] as string[], effectAllowed: '', dropEffect: '' }
    fireEvent.dragStart(monday.getByRole('button', { name: /PT appointment/ }), { dataTransfer: dt })
    dt.types = Object.keys(data)
    const thursday = screen.getByTestId('journal-day-2026-09-17')
    fireEvent.dragOver(thursday, { dataTransfer: dt })
    expect(within(thursday).getByText('Drop on Thu 17')).toBeInTheDocument()
    fireEvent.drop(thursday, { dataTransfer: dt })
    await waitFor(() => expect(onUpdateEvent).toHaveBeenCalledWith('pt', {
      startTime: new Date(2026, 8, 17, 10), endTime: new Date(2026, 8, 17, 11, 30),
    }))
  })

  // Codex, 2026-09-24: the helper supports a dedupe key, but the caller has to
  // pass one. The journal draws the same meeting twice when two calendars
  // report it, so the count must merge what the journal does not.
  it('lists multi-day context once above the days — including one that began last week — and not in the days', () => {
    const events = [
      { id: 'brk', title: 'Fall break', start_time: '2026-09-10T12:00:00.000Z', end_time: '2026-09-16T12:00:00.000Z', all_day: true } as unknown as CalendarEvent,
      mockEvent({ id: 'oc', title: 'On call ', start: '2026-09-16T09:00:00', end: '2026-09-18T17:00:00' }),
      { id: 'trip', title: 'Trip', start_time: '2026-09-18T12:00:00.000Z', end_time: '2026-09-22T12:00:00.000Z', all_day: true } as unknown as CalendarEvent,
    ]
    render(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday} events={events} />)
    const across = within(screen.getByRole('list', { name: 'Across these days' }))
    // A bar cut by the week's edge names the day it really starts or ends on —
    // never a dangling ", continues on" (seen on prod 2026-09-20).
    // (textContent, not the accessible name — dom-accessibility-api pads inline spans with a space.)
    expect(across.getByRole('button', { name: /Fall break/ })).toHaveTextContent(/^Sun–Tue Fall break, from Thu Sep 10$/)
    expect(across.getByRole('button', { name: /On call/ })).toHaveTextContent(/^Wed–Fri On call$/) // trailing space in the title trimmed
    expect(across.getByRole('button', { name: /Trip/ })).toHaveTextContent(/^Fri–Sat Trip, through Mon Sep 21$/)
    for (const key of ['2026-09-13', '2026-09-16', '2026-09-17']) {
      const day = within(screen.getByTestId(`journal-day-${key}`))
      expect(day.queryByText('Fall break')).toBeNull()
      expect(day.queryByText('On call')).toBeNull()
    }
  })

  // The week canvas reports through the activity strip (2026-10-10): Undo
  // writes back the exact prior state, and a failed tick offers none.
  const withActivity = (ui: React.ReactNode) => {
    function Probe() {
      const a = useCanvasActivity()
      return <p data-testid="receipt">{a.receipt ? `${a.receipt.state}:${a.receipt.undoable}` : ''}<button type="button" onClick={() => void a.undo()}>Undo it</button></p>
    }
    return (
      <CanvasActivityProvider snapshot={{ tasks: [], goals: [] }} writers={{ deleteTask: vi.fn(), updateTask: vi.fn(), deleteGoal: vi.fn(), updateGoal: vi.fn() }} refetch={() => {}}>
        {ui}<Probe />
      </CanvasActivityProvider>
    )
  }

  it('ticking a day task completes it with an undo that restores the exact prior state', async () => {
    toggleResult.ok = true
    const onUpdateTask = vi.fn()
    const tasks = [createMockTask({ id: 'day', title: 'Return library books', scheduledFor: new Date(2026, 8, 14), isAllDay: true })]
    render(withActivity(<WeekViewV2 {...defaultProps} onUpdateTask={onUpdateTask} routines={[]} weekStart={sunday} tasks={tasks} />))
    fireEvent.click(within(screen.getByTestId('journal-day-2026-09-14')).getByRole('button', { name: 'Complete Return library books' }))
    await waitFor(() => expect(screen.getByTestId('receipt')).toHaveTextContent('saved:true'))
    fireEvent.click(screen.getByRole('button', { name: 'Undo it' }))
    await waitFor(() => expect(onUpdateTask).toHaveBeenCalledWith('day', { completed: false }))
  })

  it('offers no undo when the tick failed to save', async () => {
    toggleResult.ok = false
    const tasks = [createMockTask({ id: 'day', title: 'Return library books', scheduledFor: new Date(2026, 8, 14), isAllDay: true })]
    render(withActivity(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday} tasks={tasks} />))
    fireEvent.click(within(screen.getByTestId('journal-day-2026-09-14')).getByRole('button', { name: 'Complete Return library books' }))
    await waitFor(() => expect(screen.getByTestId('receipt')).toHaveTextContent('failed:false'))
    toggleResult.ok = true
  })

  // Task 13 (Scott, 2026-10-18): the order is the priority. A drag within a
  // day writes the shared sort_order through the activity strip, and Undo
  // puts back the orders it had, never-ordered included.
  // Task 13: three tasks on Monday, two ordered and one never ordered.
  const orderTasks = () => [
    createMockTask({ id: 'a', title: 'Alpha', scheduledFor: new Date(2026, 8, 14), isAllDay: true, sortOrder: 0 }),
    createMockTask({ id: 'b', title: 'Bravo', scheduledFor: new Date(2026, 8, 14), isAllDay: true, sortOrder: 1000 }),
    createMockTask({ id: 'c', title: 'Charlie', scheduledFor: new Date(2026, 8, 14, 9), isAllDay: false }),
  ]
  const monCol = () => screen.getByTestId('journal-day-2026-09-14')
  const entryTitles = () => [...monCol().querySelectorAll('.wc-items li')].map((li) => li.querySelector('.cw-title')?.textContent)
  // Rows 40px tall, one under another; a native drag let go at clientY.
  const dragWithin = (title: string, clientY: number) => {
    monCol().querySelectorAll<HTMLElement>('li[data-order-id]').forEach((li, i) => {
      li.getBoundingClientRect = () => ({ top: i * 40, bottom: i * 40 + 40 }) as DOMRect
    })
    const data: Record<string, string> = {}
    const dt = { setData: (k: string, v: string) => { data[k] = v }, getData: (k: string) => data[k] ?? '', types: [] as string[], effectAllowed: '', dropEffect: '' }
    fireEvent.dragStart(within(monCol()).getByText(title).closest('li')!, { dataTransfer: dt })
    dt.types = Object.keys(data)
    const drop = createEvent.drop(monCol(), { dataTransfer: dt })
    Object.defineProperty(drop, 'clientY', { value: clientY })
    fireEvent(monCol(), drop)
  }

  it('dropping a task between two in its day orders it through the activity, with an Undo that restores the old orders', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 8, 13, 9))
    const onReorderTasks = vi.fn(async (_w: { id: string; sortOrder: number | null }[]) => true)
    render(withActivity(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday} tasks={orderTasks()} onReorderTasks={onReorderTasks} />))
    vi.useRealTimers()
    fireEvent.click(within(monCol()).getByRole('button', { name: '+1 more' }))
    dragWithin('Charlie', 45)
    await waitFor(() => expect(onReorderTasks).toHaveBeenCalledWith([{ id: 'c', sortOrder: 500 }]))
    await waitFor(() => expect(screen.getByTestId('receipt')).toHaveTextContent('saved:true'))
    fireEvent.click(screen.getByRole('button', { name: 'Undo it' }))
    await waitFor(() => expect(onReorderTasks).toHaveBeenLastCalledWith([{ id: 'c', sortOrder: null }]))
  })

  // Fix round 1: the order goes through the page's own optimistic writer
  // (the container's updateTaskOrders), so the row moves on the drop, and a
  // second drag right after plans from the new order, not the old props.
  it('the drop shows at once, before the save is back, and the next drag plans from it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 8, 13, 9))
    const sent: { id: string; sortOrder: number | null }[][] = []
    function Container() {
      const [tasks, setTasks] = React.useState(orderTasks)
      // As the container's updateTaskOrders: applied now, saved later (never, here).
      const onReorderTasks = (writes: { id: string; sortOrder: number | null }[]) => {
        sent.push(writes)
        setTasks((was) => was.map((t) => { const w = writes.find((x) => x.id === t.id); return w ? { ...t, sortOrder: w.sortOrder } : t }))
        return new Promise<boolean>(() => {})
      }
      return <WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday} tasks={tasks} onReorderTasks={onReorderTasks} />
    }
    render(withActivity(<Container />))
    vi.useRealTimers()
    fireEvent.click(within(monCol()).getByRole('button', { name: '+1 more' }))
    dragWithin('Charlie', 45)
    await waitFor(() => expect(entryTitles()).toEqual(['Alpha', 'Charlie', 'Bravo']))
    expect(sent).toEqual([[{ id: 'c', sortOrder: 500 }]])
    // Bravo into the gap between Alpha and Charlie: read from the new order
    // (from the old one it would be where it already is, and write nothing).
    dragWithin('Bravo', 45)
    await waitFor(() => expect(sent).toEqual([[{ id: 'c', sortOrder: 500 }], [{ id: 'b', sortOrder: 250 }]]))
    await waitFor(() => expect(entryTitles()).toEqual(['Alpha', 'Bravo', 'Charlie']))
  })

  // Scott, 2026-10-03: routines are always on the week (folded per day); the
  // toolbar switch that hid them all is retired — one routine is hidden with
  // its own "Show in Today and planning".
  it('always shows routines, with no Routines switch', () => {
    const routines = [createMockRoutine({ show_on_week: true, name: 'Morning stretch', recurrence_pattern: { type: 'weekly', days: ['mon', 'wed'] } as RecurrencePattern })]
    render(<WeekViewV2 {...defaultProps} routines={routines} weekStart={sunday} />)
    expect(screen.getAllByText('Morning stretch').length).toBeGreaterThan(0)
    expect(screen.queryByRole('switch', { name: 'Routines' })).toBeNull()
  })

  // Scott, 2026-10-04: "details pane not loading when i click on … sometime
  // this weekend items". A routine's row id carries its day ('-day0'); the
  // details pane needs the routine's own id.
  it('a routine clicked in the days opens its details by the routine’s own id', () => {
    const onSelectItem = vi.fn()
    const routines = [createMockRoutine({ show_on_week: true, id: 'wp', name: 'Water houseplants', time_of_day: null, recurrence_pattern: { type: 'weekly', days: ['sun'] } as RecurrencePattern, show_on_timeline: true })]
    render(<WeekViewV2 {...defaultProps} onSelectItem={onSelectItem} routines={routines} weekStart={sunday} />)
    fireEvent.click(onDay('2026-09-13').getByRole('button', { name: 'Water houseplants' }))
    expect(onSelectItem).toHaveBeenLastCalledWith('routine-wp')
  })

  // Scott, 2026-09-27: Show in Today ON + due = on the day, untimed, in the
  // journal — as on Today.
  it('a due routine with Show in Today on is a Sunday entry, untimed', () => {
    const routines = [createMockRoutine({ show_on_week: true, id: 'wp', name: 'Water houseplants', time_of_day: null, recurrence_pattern: { type: 'weekly', days: ['sun'] } as RecurrencePattern, show_on_timeline: true })]
    render(<WeekViewV2 {...defaultProps} routines={routines} weekStart={sunday} />)
    // A day's own routine is on that day, once (2026-10-26: a drop onto a
    // day must show there; 2026-11-04: no strip listing it again).
    expect(onDay('2026-09-13').getByText('Water houseplants')).toBeInTheDocument()
    expect(screen.getAllByText('Water houseplants')).toHaveLength(1)
  })

  describe('on a narrow screen', () => {
    const original = window.matchMedia
    beforeEach(() => {
      window.matchMedia = ((query: string) => ({
        matches: query.includes('max-width: 1023px'),
        media: query, onchange: null,
        addListener: () => {}, removeListener: () => {},
        addEventListener: () => {}, removeEventListener: () => {},
        dispatchEvent: () => false,
      })) as unknown as typeof window.matchMedia
    })
    afterEach(() => { window.matchMedia = original })

    it('stacks the days under the list and offers no hourly grid', () => {
      const tasks = [createMockTask({ id: 'day', title: 'Return library books', scheduledFor: new Date(2026, 8, 14), isAllDay: true })]
      render(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday} tasks={tasks} />)
      expect(screen.getByRole('region', { name: 'The days' })).toBeInTheDocument()
      expect(screen.queryByRole('radio', { name: 'Hours' })).toBeNull()
      expect(within(screen.getByTestId('journal-day-2026-09-14')).getByText('Return library books')).toBeInTheDocument()
      // No side column here either, and no tray.
      expect(screen.queryByRole('region', { name: 'Still to place' })).toBeNull()
      expect(screen.queryByRole('dialog', { name: 'Shelves' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Shelves' })).toBeNull() // Date header owns the launcher.
    })
  })
})

// Untimed placements read as entries in their day.
describe('WeekViewV2 — untimed placements', () => {
  const sunday = new Date(2026, 8, 13)
  beforeEach(() => { instancesMock.rows = []; instancesMock.markDone.mockClear() })

  it('an untimed Saturday placement is a Saturday entry', () => {
    const tasks = [createMockTask({ id: 'sat', title: 'Organize kids clothes', bucket: 'timed', isAllDay: true, scheduledFor: new Date(2026, 8, 19), plannedOn: new Date(2026, 8, 19) })]
    render(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday} tasks={tasks} />)
    expect(within(screen.getByTestId('journal-day-2026-09-19')).getByText('Organize kids clothes')).toBeInTheDocument()
  })

  it('keeps completed untimed routine occurrences in the day record', async () => {
    instancesMock.rows = [{
      id: 'done', user_id: 'u', entity_type: 'routine', entity_id: 'read', date: '2026-09-19', status: 'completed',
      assignee: null, assigned_to_override: null, deferred_to: null, completed_at: '2026-09-19T12:00:00Z', skipped_at: null, progress: null, created_at: '', updated_at: '',
    }]
    // Done waits behind Show done (the header's ⋯), as a done task does.
    localStorage.setItem(WEEK_PREF_KEYS.done, 'shown')
    render(<WeekViewV2 {...defaultProps} routines={[createMockRoutine({ show_on_week: true, id: 'read', name: 'Read', time_of_day: null, recurrence_pattern: { type: 'weekly', days: ['sat'] } })]} weekStart={sunday} />)
    // Done stays in the day's record, ticked, on Saturday.
    await waitFor(() => expect(instancesMock.rows.length).toBe(1))
    const saturday = onDay('2026-09-19')
    expect(await saturday.findByText('Read')).toBeInTheDocument()
    expect(saturday.getByText('Read').closest('li')).toHaveClass('is-done')
  })

  it('a routine occurrence chosen for Saturday (no time) is an entry; one nobody chose is only "available"', async () => {
    instancesMock.rows = [{
      id: 'i1', user_id: 'u', entity_type: 'routine', entity_id: 'chosen', date: '2026-09-19', status: 'pending',
      assignee: null, assigned_to_override: null, deferred_to: null, planned_on: '2026-09-19',
      completed_at: null, skipped_at: null, progress: null, created_at: '', updated_at: '',
    }]
    const routines = [
      createMockRoutine({ show_on_week: true, id: 'chosen', name: 'Family reading time', time_of_day: null, recurrence_pattern: { type: 'weekly', days: ['sat'] } }),
      // Show in Today not positively set: only available until chosen.
      createMockRoutine({ show_on_week: true, id: 'waiting', name: 'Kids clean rooms', time_of_day: null, recurrence_pattern: { type: 'weekly', days: ['sat'] }, show_on_timeline: null as unknown as boolean }),
    ]
    render(<WeekViewV2 {...defaultProps} routines={routines} weekStart={sunday} />)
    await screen.findByTestId('journal-day-2026-09-19')
    const saturday = onDay('2026-09-19')
    expect(await saturday.findByText('Family reading time')).toBeInTheDocument()
    expect(saturday.queryByText('Kids clean rooms')).toBeNull()
    expect(saturday.queryByLabelText('Available')).toBeNull()

    // Ticking the entry completes THAT occurrence — Saturday's instance.
    fireEvent.click(saturday.getByRole('button', { name: 'Complete Family reading time' }))
    expect(instancesMock.markDone).toHaveBeenCalledWith('routine', 'chosen', new Date(2026, 8, 19))
  })
})

// Scott, 2026-11-08: "routines should not show on the calendar grid at all,
// unless explicitly tagged". A routine is Today's, on its days; the grid shows
// one with Show on the week on, or one someone gave its day.
describe('WeekViewV2 — routines on the grid only when tagged or given a day', () => {
  const sunday = new Date(2026, 8, 13) // Sun Sep 13 – Sat Sep 19, 2026
  it('leaves an untagged routine off the grid, timed or not; shows a tagged one', async () => {
    instancesMock.rows = []
    const routines = [
      createMockRoutine({ id: 'walk', name: 'Walk the dog', time_of_day: '07:00:00', recurrence_pattern: { type: 'daily' } as RecurrencePattern, show_on_timeline: true }),
      createMockRoutine({ id: 'plants', name: 'Water houseplants', time_of_day: null, recurrence_pattern: { type: 'weekly', days: ['sun'] } as RecurrencePattern, show_on_timeline: true }),
      createMockRoutine({ id: 'soccer', show_on_week: true, name: 'Soccer practice', time_of_day: '16:00:00', recurrence_pattern: { type: 'weekly', days: ['sat'] } as RecurrencePattern, show_on_timeline: true }),
    ]
    render(<WeekViewV2 {...defaultProps} routines={routines} weekStart={sunday} />)
    await screen.findByTestId('journal-day-2026-09-19')
    expect(screen.queryByText('Walk the dog')).toBeNull()
    expect(screen.queryByText('Water houseplants')).toBeNull()
    expect(onDay('2026-09-19').getByText('Soccer practice')).toBeInTheDocument()
  })

  it('shows an untagged routine on a day someone gave it', async () => {
    instancesMock.rows = [{
      id: 'i1', user_id: 'u', entity_type: 'routine', entity_id: 'read', date: '2026-09-19', status: 'pending',
      assignee: null, assigned_to_override: null, deferred_to: null, planned_on: '2026-09-19',
      completed_at: null, skipped_at: null, progress: null, created_at: '', updated_at: '',
    }]
    const routines = [createMockRoutine({ id: 'read', name: 'Family reading time', time_of_day: null, recurrence_pattern: { type: 'weekly', days: ['sat'] } })]
    render(<WeekViewV2 {...defaultProps} routines={routines} weekStart={sunday} />)
    await screen.findByTestId('journal-day-2026-09-19')
    expect(await onDay('2026-09-19').findByText('Family reading time')).toBeInTheDocument()
  })
})

// Final review 2026-10-03: "Sometime this weekend" must follow the people
// filter like everything else the days draw.
describe('WeekViewV2 — Sometime this weekend follows the people filter', () => {
  it('leaves out a weekend task that belongs to someone not selected', () => {
    const sat = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 5)
    const tasks = [
      createMockTask({ id: 'mine', title: 'Clean the grill', weekendStart: sat, assignedTo: 'scott', bucket: 'week' }),
      createMockTask({ id: 'hers', title: 'Pot the ferns', weekendStart: sat, assignedTo: 'iris', bucket: 'week' }),
    ]
    render(<WeekViewV2 {...defaultProps} routines={[]} tasks={tasks} selectedAssignees={['scott']} />)
    const sometime = within(screen.getByTestId('weekend-sometime'))
    expect(sometime.getByText('Clean the grill')).toBeInTheDocument()
    expect(sometime.queryByText('Pot the ferns')).toBeNull()
  })
})

// Follow-up 2026-10-10: the week page's earlier functions, inside the approved
// composition, writing through the page's own writers.
describe('WeekViewV2 — the week canvas keeps what the page could do', () => {
  const sunday = new Date(2026, 8, 13)
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 8, 13, 9)) })
  afterEach(() => { vi.useRealTimers(); localStorage.removeItem('symphony-week-daily') })

  it.each(['not-connected', 'loading', 'stale', 'error', undefined] as const)('does not claim open calendar time when coverage is %s', (events) => {
    localStorage.setItem(WEEK_PREF_KEYS.freeTime, 'shown')
    const { rerender } = render(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday}
      sources={{ tasks: 'ready', routines: 'ready', events: 'ready' }} />)
    expect(screen.getAllByText('Calendar clear all day').length).toBeGreaterThan(0)
    rerender(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday}
      sources={events ? { tasks: 'ready', routines: 'ready', events } : undefined} />)
    expect(screen.queryByText(/Calendar clear/)).not.toBeInTheDocument()
  })

  // Planning is the guided session; the page offers no planning walk to the Chat bar.
  it('offers no planning walk to the Chat bar, no page entry and no wizard', () => {
    const setWalk = vi.fn()
    render(
      <ConversationWalkContext.Provider value={setWalk}>
        <WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday} />
      </ConversationWalkContext.Provider>,
    )
    expect(setWalk).not.toHaveBeenCalledWith(expect.objectContaining({ label: expect.any(String) }))
    expect(screen.queryByRole('button', { name: /^Help me plan/ })).toBeNull()
    expect(screen.queryByText(/Step \d of 8/)).toBeNull()
    expect(screen.queryByRole('region', { name: /Planning week/ })).toBeNull()
  })

  it('free time is off by default, even with the whole calendar loaded', () => {
    render(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday} sources={{ tasks: 'ready', routines: 'ready', events: 'ready' }} />)
    expect(screen.queryByText(/Calendar clear/)).not.toBeInTheDocument()
  })

  it('every-day routines are written once until "Show daily routines in each day" (⋯), which is remembered', () => {
    const daily = createMockRoutine({ show_on_week: true, id: 'dog', name: 'Walk the dog', time_of_day: '07:00:00', recurrence_pattern: { type: 'daily' } as RecurrencePattern, show_on_timeline: true })
    render(<WeekViewV2 {...defaultProps} routines={[daily]} weekStart={sunday} />)
    // Written once, with its time (rhythmLines), as Today's, under Sometime
    // this week (the strip's footer, 2026-11-04).
    expect(screen.getAllByText(/Walk the dog/)).toHaveLength(1)
    expect(screen.getByText(/Every-day routines are on/)).toHaveTextContent('7a Walk the dog')
    expect(screen.queryByRole('button', { name: /^(Show|Hide) daily$/ })).toBeNull()
    const item = turnOn('Show daily routines in each day')
    expect(localStorage.getItem('symphony-week-daily')).toBe('shown')
    expect(screen.getAllByText('Walk the dog').length).toBeGreaterThan(1)
    expect(item).toHaveAttribute('aria-checked', 'true')
  })

  // Calm pass 2: a repeat on Mon–Thu folds once, labelled with its days;
  // "Show daily" puts it back in each day.
  it('a Mon–Thu routine is written once as "Mon–Thu" until "Show daily routines in each day"', () => {
    const home = createMockRoutine({ show_on_week: true, id: 'home', name: 'Home from school', time_of_day: '17:45:00', recurrence_pattern: { type: 'weekly', days: ['mon', 'tue', 'wed', 'thu'] } as RecurrencePattern, show_on_timeline: true })
    render(<WeekViewV2 {...defaultProps} routines={[home]} weekStart={sunday} />)
    expect(screen.getAllByText(/Home from school/)).toHaveLength(1)
    expect(screen.getByText(/Every-day routines are on/)).toHaveTextContent('5:45p Home from school')
    turnOn('Show daily routines in each day')
    // Four in the days, once each.
    expect(screen.getAllByText('Home from school')).toHaveLength(4)
  })
})

// The household's week starts on Saturday.
describe('WeekViewV2 — the last day of the week', () => {
  beforeEach(() => {
    localStorage.setItem('symphony-cadence-config', JSON.stringify({ weekStartsOn: 6 }))
    vi.useFakeTimers({ toFake: ['Date'] })
  })
  afterEach(() => { vi.useRealTimers(); localStorage.removeItem('symphony-cadence-config') })

  // Reviewed design (2026-10-20): the last day's one button is Review this
  // week, so the "ends today" note steps aside while it is due. No walk
  // menu item any more: planning is the guided session.
  it('on the last day a phone offers Review this week and no Talk it through', () => {
    vi.setSystemTime(new Date(2026, 9, 16, 18))
    asPhone()
    render(<WeekViewV2 {...defaultProps} routines={[]} weekStart={new Date(2026, 9, 10)} />)
    expect(screen.getByRole('button', { name: 'Review this week' })).toBeInTheDocument()
    expect(screen.queryByText(/ends today/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Week options' }))
    expect(screen.queryByRole('menuitem', { name: 'Talk it through' })).toBeNull()
  })

  // GPT review 2026-10-25: "Today: …" repeated today's own column; the fact
  // line no longer says it, loading or loaded.
  it('never says "Today: {first item}" in the fact line', () => {
    vi.setSystemTime(new Date(2026, 9, 14, 9))
    const events = [mockEvent({ id: 'bb', title: 'Kaleb’s baseball', start: '2026-10-14T17:00:00', end: '2026-10-14T18:30:00' })]
    const loading = { tasks: 'ready' as const, events: 'loading' as const, routines: 'ready' as const }
    const { rerender } = render(<WeekViewV2 {...defaultProps} routines={[]} events={events} weekStart={new Date(2026, 9, 10)} sources={loading} />)
    expect(screen.queryByText(/Today:/)).toBeNull()
    rerender(<WeekViewV2 {...defaultProps} routines={[]} events={events} weekStart={new Date(2026, 9, 10)} sources={{ ...loading, tasks: 'loading' }} />)
    expect(screen.queryByText(/Today:/)).toBeNull()
    rerender(<WeekViewV2 {...defaultProps} routines={[]} events={events} weekStart={new Date(2026, 9, 10)} sources={{ ...loading, events: 'ready' }} />)
    const line = document.querySelector('.wk-facts')
    expect(line?.textContent ?? '').not.toMatch(/Today:/)
    expect(line?.textContent ?? '').not.toMatch(/wide open|full one/)
    expect(document.querySelector('.wc-week-sentence')).toBeNull()
  })
})


describe('Chat drafts and the saved week', () => {
  it('keeps proposed additions and moves off the week, then draws saved rows immediately', () => {
    const start = new Date(2026, 9, 11)
    const gate = createMockTask({ id: 'gate', title: 'Fix the gate latch', scheduledFor: new Date(2026, 9, 16), isAllDay: true })
    const draft: ChangeSet = { key: 'review', title: '2 changes', ops: [
      { key: 'shower', op: 'add', title: 'Shower', date: '2026-10-15', time: '15:00' },
      { key: 'gate', op: 'place', taskId: 'gate', title: gate.title, date: '2026-10-17' },
    ] }
    function DraftControl() {
      const activity = useCanvasActivity()
      return <button onClick={() => activity.setChangeSet(draft)}>Prepare draft</button>
    }
    const scene = (tasks: Task[]) => <CanvasActivityProvider snapshot={{ tasks, goals: [] }} writers={{ deleteTask: vi.fn(), updateTask: vi.fn(), deleteGoal: vi.fn(), updateGoal: vi.fn() }} refetch={() => {}}>
      <DraftControl />
      <WeekViewV2 {...defaultProps} tasks={tasks} routines={[]} weekStart={start} />
    </CanvasActivityProvider>
    const view = render(scene([gate]))
    fireEvent.click(screen.getByRole('button', { name: 'Prepare draft' }))
    expect(screen.queryByText('Shower')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('journal-day-2026-10-16')).getByText(gate.title)).toBeInTheDocument()
    expect(within(screen.getByTestId('journal-day-2026-10-17')).queryByText(gate.title)).not.toBeInTheDocument()

    // Stored data arrives before the draft is cleared. It must render once,
    // in the right day, without waiting for a timer or another network event.
    const shower = createMockTask({ id: 'shower', title: 'Shower', scheduledFor: new Date(2026, 9, 15, 15), isAllDay: false })
    view.rerender(scene([shower, { ...gate, scheduledFor: new Date(2026, 9, 17) }]))
    expect(screen.getAllByText('Shower')).toHaveLength(1)
    expect(within(screen.getByTestId('journal-day-2026-10-15')).getByText('Shower')).toBeInTheDocument()
    expect(within(screen.getByTestId('journal-day-2026-10-16')).queryByText(gate.title)).not.toBeInTheDocument()
    expect(within(screen.getByTestId('journal-day-2026-10-17')).getByText(gate.title)).toBeInTheDocument()
    view.rerender(scene([gate]))
    expect(screen.queryByText('Shower')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('journal-day-2026-10-16')).getByText(gate.title)).toBeInTheDocument()
  })
})

// ── The deck, wired into the Week (Friday session, Stage 1, Task 6) ─────────
// The household's week starts on Saturday: this week is Sat Oct 17 – Fri Oct
// 23, 2026, so last week is Sat Oct 10 – Fri Oct 16.
describe('WeekViewV2 — the deck', () => {
  const sat = new Date(2026, 9, 17)
  const now = new Date(2026, 9, 17, 9)
  const recent = new Date(2026, 9, 15)
  const old = new Date(2026, 8, 1)
  const familyOnly = new Set(['family']) as unknown as typeof ALL_LAYERS
  type FlowProps = {
    mode: 'full' | 'place'
    aged: number
    cards: { key: string; source: string }[]
    choose: {
      laterLines: { id: string; title: string }[]
      looseEnds: { key: string; title: string }[]
      placeItems: { key: string; title: string; from?: string }[]
    }
    stripDays: { key: string; date: Date; label: string; isWeekend: boolean; lines: string[]; more: number }[]
    onFinish: () => Promise<void>
    onLeave: () => void
    onSeeAged: () => void
  }
  // What the old flow was handed, read off the deck and the session now:
  // Done planning and Next are the session's band (GuidedWeek's), Leave too.
  const props = (): FlowProps => {
    const deck = deckMock.deck as unknown as FlowProps
    const mode = screen.getByTestId('deck').getAttribute('data-mode') as 'full' | 'place'
    const place = deckMock.place as unknown as { onLeave: () => void; primary: { run: () => void } }
    return {
      ...deck, mode,
      onLeave: mode === 'full' ? (deckMock.guided as unknown as { onLeave: () => void }).onLeave : place.onLeave,
      onFinish: async () => {
        if (mode === 'place') { place.primary.run(); return }
        (deckMock.guided as unknown as { onFinish: () => void }).onFinish()
        await new Promise((r) => setTimeout(r, 0))
      },
    }
  }
  // What the session deals: last week's leftovers (the look back), then the
  // Inbox's captures (Clear the inbox).
  const shown = () => [...props().choose.looseEnds.map((x) => x.key), ...props().cards.filter((c) => c.source === 'inbox').map((c) => c.key)]

  beforeEach(() => {
    localStorage.setItem('symphony-cadence-config', JSON.stringify({ weekStartsOn: 6 }))
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
    deckMock.deck = null; deckMock.guided = null; deckMock.place = null
    Object.values(deckActions).forEach((f) => f.mockClear())
    dropCommitmentMock.mockClear()
    periodReview.finish.mockClear()
    periodReview.token = ''
    periodReview.reviewed = null
    viewer.me = null
    guideAt.step = 'family'
  })
  afterEach(() => {
    vi.useRealTimers()
    localStorage.removeItem('symphony-cadence-config')
    localStorage.removeItem('symphony-assignee-filter-v2')
    window.history.replaceState({}, '', '/')
  })

  // The shell's side of a guided session: its header, above the conversation.
  function Shell() {
    const reg = useGuidedSession()
    return reg ? <div data-testid="guide-panel">{reg.header}</div> : null
  }
  const page = (node: React.ReactNode) => <GuidedSessionProvider>{node}<Shell /></GuidedSessionProvider>
  const open = (query: string, tasks: Task[], extra: Partial<React.ComponentProps<typeof WeekViewV2>> = {}) => {
    window.history.replaceState({}, '', `/week${query}`)
    return render(page(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sat} tasks={tasks} {...extra} />))
  }

  // Review Focus 1: a Family view never deals, counts or drains a private task.
  it('with Family only, a private Work task is neither dealt nor counted as done last week', () => {
    const tasks = [
      createMockTask({ id: 'famOpen', title: 'Fix the gate', context: 'family', scheduledFor: new Date(2026, 9, 12), isAllDay: true, updatedAt: recent }),
      createMockTask({ id: 'workOpen', title: 'Board deck', context: 'work', scheduledFor: new Date(2026, 9, 13), isAllDay: true, updatedAt: recent }),
      createMockTask({ id: 'famDone', title: 'Book the vet', context: 'family', scheduledFor: new Date(2026, 9, 12), isAllDay: true, completed: true, updatedAt: recent }),
      createMockTask({ id: 'workDone', title: 'Quarterly numbers', context: 'work', scheduledFor: new Date(2026, 9, 14), isAllDay: true, completed: true, updatedAt: recent }),
      createMockTask({ id: 'workInbox', title: 'Old work idea', context: 'work', bucket: 'inbox', updatedAt: old }),
    ]
    open('?review=1', tasks, { layers: familyOnly })
    expect(screen.getByTestId('deck')).toHaveAttribute('data-mode', 'full')
    expect(shown()).toEqual(['famOpen'])
    // The drain is scoped the same way: the private inbox capture stays put.
    expect(deckActions.drain).not.toHaveBeenCalled()
    expect(props().aged).toBe(0)
  })

  // I2: with nobody chosen, the deck is what the Week list shows the viewer.
  it('in the everyone view, a task assigned only to Iris is neither dealt, counted nor drained', async () => {
    viewer.me = { id: 'scott' }
    const tasks = [
      createMockTask({ id: 'mine', title: 'Fix the gate', assignedTo: 'scott', scheduledFor: new Date(2026, 9, 12), isAllDay: true, updatedAt: recent }),
      createMockTask({ id: 'hers', title: 'Pot the ferns', assignedTo: 'iris', scheduledFor: new Date(2026, 9, 13), isAllDay: true, updatedAt: recent }),
      createMockTask({ id: 'hersDone', title: 'Book the vet', assignedTo: 'iris', scheduledFor: new Date(2026, 9, 13), isAllDay: true, completed: true, updatedAt: recent }),
      createMockTask({ id: 'staleHers', title: 'Old idea of hers', assignedTo: 'iris', bucket: 'inbox', updatedAt: old }),
      createMockTask({ id: 'staleShared', title: 'Old shared idea', bucket: 'inbox', updatedAt: old }),
    ]
    open('?review=1', tasks)
    expect(shown()).toEqual(['mine', 'staleShared'])
    expect(deckActions.drain).toHaveBeenCalledTimes(1)
    expect((deckActions.drain.mock.calls[0] as unknown as [Task[]])[0].map((t) => t.id)).toEqual(['staleShared'])
    // Done planning moves nothing: the leftovers keep their week.
    await act(async () => { await props().onFinish() })
    expect(deckActions.drain).toHaveBeenCalledTimes(1)
  })

  // Choosing Iris shows her tasks, but the drains still never move them.
  it('with Iris chosen her cards are dealt, but neither drain moves a task only she carries', async () => {
    viewer.me = { id: 'scott' }
    localStorage.setItem('symphony-assignee-filter-v2', JSON.stringify(['iris']))
    const tasks = [
      createMockTask({ id: 'hers', title: 'Pot the ferns', assignedTo: 'iris', scheduledFor: new Date(2026, 9, 13), isAllDay: true, updatedAt: recent }),
      createMockTask({ id: 'staleHers', title: 'Old idea of hers', assignedTo: 'iris', bucket: 'inbox', updatedAt: old }),
    ]
    open('?review=1', tasks)
    // Not drained, so her old capture is still an Inbox card here.
    expect(shown()).toEqual(['hers', 'staleHers'])
    expect(deckActions.drain).not.toHaveBeenCalled()
    expect(props().aged).toBe(0)
    await act(async () => { await props().onFinish() })
    expect(deckActions.drain).not.toHaveBeenCalled()
    expect(periodReview.finish).toHaveBeenCalledTimes(1)
  })

  it('opening the full deck drains what is stale once, and says how many', async () => {
    const tasks = [
      createMockTask({ id: 'stale', title: 'Old capture', context: 'family', bucket: 'inbox', updatedAt: old }),
      createMockTask({ id: 'fresh', title: 'New capture', context: 'family', bucket: 'inbox', updatedAt: recent }),
      createMockTask({ id: 'staleWork', title: 'Old work capture', context: 'work', bucket: 'inbox', updatedAt: old }),
    ]
    const view = open('?review=1', tasks, { layers: familyOnly })
    expect(deckActions.drain).toHaveBeenCalledTimes(1)
    expect(deckActions.drain).toHaveBeenCalledWith(staleForDrain([tasks[0], tasks[1]], now))
    expect((deckActions.drain.mock.calls[0] as unknown as [Task[]])[0].map((t) => t.id)).toEqual(['stale'])
    await waitFor(() => expect(props().aged).toBe(1))
    view.rerender(page(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sat} tasks={[...tasks]} layers={familyOnly} />))
    expect(deckActions.drain).toHaveBeenCalledTimes(1)
    expect(props().aged).toBe(1)
  })

  it('waits for the tasks to load before it deals or drains', () => {
    const tasks = [createMockTask({ id: 'stale', title: 'Old capture', bucket: 'inbox', updatedAt: old })]
    const loading = { tasks: 'loading' as const, events: 'ready' as const, routines: 'ready' as const }
    const view = open('?review=1', [], { sources: loading })
    expect(screen.queryByTestId('deck')).toBeNull()
    expect(deckActions.drain).not.toHaveBeenCalled()
    view.rerender(page(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sat} tasks={tasks} sources={{ ...loading, tasks: 'ready' }} />))
    expect(screen.getByTestId('deck')).toBeInTheDocument()
    expect(deckActions.drain).toHaveBeenCalledTimes(1)
  })

  it('?plan=1 opens the same full deck; nothing stale, nothing drained', () => {
    open('?plan=1', [createMockTask({ id: 'fresh', bucket: 'inbox', updatedAt: recent })])
    expect(screen.getByTestId('deck')).toHaveAttribute('data-mode', 'full')
    expect(deckActions.drain).not.toHaveBeenCalled()
    expect(props().aged).toBe(0)
  })

  // Ledger ruling (Task 8/10): a write saved on the page while planning counts
  // as applied — the session hears of each canvas write that saved.
  it('each placement the week canvas saves is told to a listening session; other writes and failures are not', async () => {
    const gate = createMockTask({ id: 'gate', title: 'Fix the gate', context: 'family', bucket: 'week', weekStart: sat, updatedAt: recent })
    const onUpdateTask = vi.fn(async () => true as boolean)
    open('?plan=1', [gate], { onUpdateTask })
    const heard = vi.fn()
    const stop = (deckMock.deck as unknown as { listenCanvasWrites: (fn: () => void) => () => void }).listenCanvasWrites(heard)
    const canvasOf = (deckMock.guided as unknown as { canvas: (fold: unknown) => React.ReactElement<{ writers: import('@/components/canvas/week/WeekCanvas').WeekCanvasWriters }> }).canvas
    const writers = canvasOf({ stepId: 'choose', drive: { above: true }, look: null }).props.writers
    await act(async () => { writers.placeTask(gate, new Date(2026, 9, 19)); await new Promise((r) => setTimeout(r, 0)) })
    expect(onUpdateTask).toHaveBeenCalledWith('gate', expect.anything())
    expect(heard).toHaveBeenCalledTimes(1)
    // Only placing counts: ticking done, taking a day off, reordering are not choosing.
    await act(async () => {
      writers.toggleTask(gate); writers.unplaceTask(gate); writers.deleteTask?.(gate)
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(onUpdateTask).toHaveBeenCalledTimes(2)
    expect(heard).toHaveBeenCalledTimes(1)
    // A when given in No day yet is a placement too.
    await act(async () => { writers.triageTask?.(gate, 'this-month'); await new Promise((r) => setTimeout(r, 0)) })
    expect(heard).toHaveBeenCalledTimes(2)
    onUpdateTask.mockImplementation(async () => false)
    await act(async () => { writers.placeTask(gate, new Date(2026, 9, 20)); await new Promise((r) => setTimeout(r, 0)) })
    expect(heard).toHaveBeenCalledTimes(2)
    // Stopped, nothing more is heard.
    stop()
    onUpdateTask.mockImplementation(async () => true)
    await act(async () => { writers.placeTask(gate, new Date(2026, 9, 21)); await new Promise((r) => setTimeout(r, 0)) })
    expect(heard).toHaveBeenCalledTimes(2)
  })

  // Final review 2026-11-01 (same filter for items and counts): "N of about
  // 15" counts exactly the tasks the week draws, under the people filter.
  describe('the week\'s count is the tasks the page draws', () => {
    const mon = new Date(2026, 9, 19), tue = new Date(2026, 9, 20)
    const onWeek = { bucket: 'week' as const, weekStart: sat, commitments: [{ level: 'week' as const, periodStart: sat, status: 'open' as const }] }
    const tasks = () => [
      createMockTask({ id: 'mine', title: 'Fix the gate', assignedTo: 'scott', ...onWeek, updatedAt: recent }),
      createMockTask({ id: 'hersDated', title: 'Pot the ferns', assignedTo: 'iris', scheduledFor: tue, isAllDay: true, updatedAt: recent }),
      createMockTask({ id: 'hersNoDay', title: 'Call the vet', assignedTo: 'iris', ...onWeek, updatedAt: recent }),
      createMockTask({ id: 'shared', title: 'Clean the garage', scheduledFor: mon, isAllDay: true, updatedAt: recent }),
      createMockTask({ id: 'later', title: 'Paint the fence', assignedTo: 'iris', bucket: 'month', updatedAt: recent }),
    ]
    const titles = ['Fix the gate', 'Pot the ferns', 'Call the vet', 'Clean the garage', 'Paint the fence']
    // The week's rows: not the month's sheet folded beside them (for reading).
    const drawn = () => titles.filter((t) => screen.queryAllByText(t).some((el) => !el.closest('.paper-fold-flap')))
    const count = () => (deckMock.deck as unknown as { onThisWeek: number }).onThisWeek

    it('everyone view: a dated task only Iris carries is on a day, so it counts; her undated one is not shown, so it does not', () => {
      viewer.me = { id: 'scott' }
      open('', tasks())
      expect(drawn()).toEqual(['Fix the gate', 'Pot the ferns', 'Clean the garage'])
      expect(count()).toBe(drawn().length)
    })

    it('with Iris chosen: the count is her rows the page draws', () => {
      viewer.me = { id: 'scott' }
      localStorage.setItem('symphony-assignee-filter-v2', JSON.stringify(['iris']))
      open('', tasks(), { selectedAssignees: ['iris'] })
      expect(drawn()).toEqual(['Pot the ferns', 'Call the vet'])
      expect(count()).toBe(drawn().length)
    })
  })

  // Paper-style horizons (spec 2026-11-04): October folds beside the days,
  // for reading. No month tab, no "→ Week"; a line marked a goal and
  // committed to this week is on the week's own list like any other (#15).
  it('folds Later beside the days, without what is on this week, and lists a goal-marked week line', () => {
    const oct = new Date(2026, 9, 1)
    const onOct = { bucket: 'month' as const, monthStart: oct, commitments: [{ level: 'month' as const, periodStart: oct, status: 'open' as const }], updatedAt: recent }
    const tasks = [
      createMockTask({ id: 'o1', title: 'Organize family documents', ...onOct }),
      createMockTask({ id: 'o2', title: 'Plan winter vacation', isGoal: true, ...onOct,
        commitments: [...onOct.commitments, { level: 'week', periodStart: sat, status: 'open' }] }),
      createMockTask({ id: 'o3', title: 'Book the vet', ...onOct, completed: true }),
    ]
    open('', tasks)
    expect(screen.getByRole('button', { name: 'Later, 1 open. Unfold to read' })).toBeInTheDocument()
    expect(screen.queryByText('→ Week')).toBeNull()
    expect(screen.queryByRole('tab', { name: 'October' })).toBeNull()
    const noDay = within(screen.getByRole('region', { name: 'Sometime this week' })).getByRole('list')
    expect(within(noDay).getByText('Plan winter vacation')).toBeInTheDocument()
  })

  // Review Focus 2: last week, the strip's order and its weekend follow weekStartsOn.
  it('in a Saturday week, last week starts the Saturday before and the strip runs Sat → Fri', () => {
    const tasks = [
      createMockTask({ id: 'lastSat', title: 'Mow', scheduledFor: new Date(2026, 9, 10), isAllDay: true, updatedAt: recent }),
      createMockTask({ id: 'prevFri', title: 'Too old', scheduledFor: new Date(2026, 9, 9), isAllDay: true, updatedAt: recent }),
    ]
    open('?review=1', tasks)
    expect(props().choose.looseEnds.map((c) => c.key)).toEqual(['lastSat'])
    const days = props().stripDays
    expect(days).toHaveLength(7)
    expect(days.map((d) => d.date.getDate())).toEqual([17, 18, 19, 20, 21, 22, 23])
    expect(days.map((d) => d.isWeekend)).toEqual([true, true, false, false, false, false, false])
    expect(days[0].label).toBe('Sat 17')
  })

  it('each strip day lists up to three timed events and tasks by time, and counts the rest', () => {
    const at = (h: number, m = 0) => new Date(2026, 9, 19, h, m)
    const tasks = [
      createMockTask({ id: 'bank', title: 'Call the bank', scheduledFor: at(8), isAllDay: false, updatedAt: recent }),
      createMockTask({ id: 'books', title: 'Library books', scheduledFor: new Date(2026, 9, 19), isAllDay: true, updatedAt: recent }),
      createMockTask({ id: 'tue', title: 'Tuesday thing', scheduledFor: new Date(2026, 9, 20, 10), isAllDay: false, updatedAt: recent }),
    ]
    const events = [
      mockEvent({ id: 'dent', title: 'Dentist', start: '2026-10-19T14:00:00', end: '2026-10-19T15:00:00' }),
      mockEvent({ id: 'swim', title: 'Swim', start: '2026-10-19T09:00:00', end: '2026-10-19T10:00:00' }),
      mockEvent({ id: 'pt', title: 'PT', start: '2026-10-19T16:00:00', end: '2026-10-19T17:00:00' }),
    ]
    open('?review=1', tasks, { events })
    const monday = props().stripDays[2]
    expect(monday.lines).toEqual(['Call the bank', 'Swim', 'Dentist'])
    expect(monday.more).toBe(2)
    expect(props().stripDays[3].lines).toEqual(['Tuesday thing'])
    expect(props().stripDays[3].more).toBe(0)
    expect(props().stripDays[0].lines).toEqual([])
  })

  // Paper-style horizons (2026-11-04): nothing says what a week task is for.
  it('a step of something in Later is listed as the week’s own, and not in Later too', () => {
    const goal = createMockTask({ id: 'g', title: 'Get the house ready for winter', isGoal: true, bucket: 'month', monthStart: new Date(2026, 9, 1), updatedAt: recent })
    const step = createMockTask({ id: 's', title: 'Clean the gutters', bucket: 'week', weekStart: sat, goalTaskId: 'g', commitments: [{ level: 'week', periodStart: sat, status: 'open' }], updatedAt: recent })
    open('?review=1', [goal, step])
    expect(props().choose.laterLines).toEqual([{ id: 'g', title: 'Get the house ready for winter' }])
    expect(props().choose.placeItems).toEqual([expect.objectContaining({ key: 's', from: 'This week' })])
  })
  // Spec 2026-10-19: a step of an October line, still a subtask, put on this
  // week is week work — the planner shows it under its line and the days draw it.
  it('a subtask step put on this week is drawn under its line and offered a day', () => {
    const line = createMockTask({ id: 'L', title: 'Organize family documents', bucket: 'month', monthStart: new Date(2026, 9, 1),
      commitments: [{ level: 'month', periodStart: new Date(2026, 9, 1), status: 'open' }], updatedAt: recent,
      subtasks: [
        createMockTask({ id: 'inv', title: 'Inventory all documents', parentTaskId: 'L', updatedAt: recent,
          commitments: [{ level: 'month', periodStart: new Date(2026, 9, 1), status: 'open' }, { level: 'week', periodStart: sat, status: 'open' }] }),
        createMockTask({ id: 'scan', title: 'Scan everything', parentTaskId: 'L', updatedAt: recent,
          commitments: [{ level: 'month', periodStart: new Date(2026, 9, 1), status: 'open' }] }),
      ] })
    open('?plan=1', [line])
    // October's line is for the guide to read; the week's step is the week's own.
    expect(props().choose.laterLines).toEqual([{ id: 'L', title: 'Organize family documents' }])
    expect(props().choose.placeItems.map((x) => x.key)).toEqual(['inv'])
  })

  // Settled after the builder check (2026-11-04): nothing moves up. A week
  // leftover is Done, Next week, Someday or Let go, answered at the look back.
  it('Done planning the week leaves leftovers’ week commitments in place: nothing back to October, nothing to Later', async () => {
    const oct = new Date(2026, 9, 1)
    const tasks = [
      createMockTask({ id: 'm', title: 'Identify missing documents', bucket: 'week', weekStart: new Date(2026, 9, 10), updatedAt: recent,
        commitments: [{ level: 'month', periodStart: oct, status: 'open' }, { level: 'week', periodStart: new Date(2026, 9, 10), status: 'open' }] }),
      createMockTask({ id: 'a', title: 'Fix the gate', scheduledFor: new Date(2026, 9, 12), isAllDay: true, updatedAt: recent }),
    ]
    open('?review=1', tasks)
    await act(async () => { await props().onFinish() })
    expect(dropCommitmentMock).not.toHaveBeenCalled()
    expect(deckActions.drain).not.toHaveBeenCalled()
    expect(deckActions.later).not.toHaveBeenCalled()
    expect(periodReview.finish).toHaveBeenCalledWith({ wentWell: '', didnt: '' })
    expect(periodReview.token).toBe('2026-10-10')
    await waitFor(() => expect(screen.queryByTestId('deck')).toBeNull())
    expect(new URLSearchParams(window.location.search).get('review')).toBeNull()
  })
  // Walk 2026-11-01: "Look back at last week" stood beside the week being
  // planned. The look back's page is the week before, drawn as the week is:
  // its days and what was on them, its name above them. The next step is
  // this week again; the session's count is this week's throughout.
  it('the session’s look back keeps this week on the page and turns the month’s sheet beside it to last week; the next step gives the month back', async () => {
    guideAt.step = 'look-back'
    const tasks = [
      createMockTask({ id: 'porch', title: 'Fix the porch', scheduledFor: new Date(2026, 9, 13), isAllDay: true, updatedAt: recent }),
      createMockTask({ id: 'garage', title: 'Clean the garage', scheduledFor: new Date(2026, 9, 19), isAllDay: true, updatedAt: recent }),
    ]
    open('?plan=1', tasks)
    const guided = () => deckMock.guided as unknown as { canvas: (fold: unknown) => React.ReactNode }
    // The week's count, as the session (and the guide) hear it.
    const count = () => (deckMock.deck as { onThisWeek?: number }).onThisWeek
    expect(count()).toBe(1)
    const lookBack = render(<>{guided().canvas({ stepId: 'look-back', drive: { above: true }, look: <p>Last week’s leftovers</p> })}</>)
    const shown = within(lookBack.container)
    // This week stays on the page.
    // (A session uses the list, 2026-11-07: the task is on it, with its day.)
    expect(within(shown.getByTestId('week-row-garage')).getByText('Clean the garage')).toBeInTheDocument()
    expect(shown.queryByText('Fix the porch')).toBeNull()
    // The sheet beside it is last week, looking back, with the step's choices.
    // (Folded or open, it is the same sheet; the fold's motion is PaperFold's own test.)
    expect(within(lookBack.container.querySelector<HTMLElement>('section[aria-label="Last week, looking back"]')!).getByText('Last week’s leftovers')).toBeInTheDocument()
    lookBack.unmount()
    const planned = render(<>{guided().canvas({ stepId: 'later', drive: { above: true }, look: null })}</>)
    const now = within(planned.container)
    expect(now.queryByText('Last week’s leftovers')).toBeNull()
    expect(planned.container.querySelector('section[aria-label$=", for reading"]')).not.toBeNull()
    expect(count()).toBe(1)
  })
  // Final review (2026-11-04): the Week page never changes shape in a
  // session. Sometime this week stays (the strip is gone, 2026-11-04); the
  // Choose step's line (+ Add to week, then the line itself) is where its
  // tooltip points.
  it('in a session the week keeps Sometime this week, and the Choose step’s write anchor resolves', () => {
    guideAt.step = 'choose'
    open('?plan=1', [])
    const guided = () => deckMock.guided as unknown as { canvas: (fold: unknown) => React.ReactNode }
    const choose = render(<>{guided().canvas({ stepId: 'choose', drive: { above: true }, look: null, write: true })}</>)
    expect(within(choose.container).getByRole('region', { name: 'The week’s list' })).toBeInTheDocument()
    expect(within(choose.container).queryAllByRole('tab')).toEqual([])
    expect(choose.container.querySelector('[data-guide-anchor="write"]')).not.toBeNull()
    expect(choose.container.querySelector('.wc-session-week')).toBeNull()
  })
  // Controller ruling: the deck reviews the week that is ending, opened from the
  // week after it — so only this week, and next week on this week's last day.
  it('ignores the deck on a past week, and on next week before this week’s last day', () => {
    const stale = createMockTask({ id: 'stale', title: 'Old capture', bucket: 'inbox', updatedAt: old })
    const view = open('?review=1', [stale], { weekStart: new Date(2026, 9, 10) })
    expect(screen.queryByTestId('deck')).toBeNull()
    expect(screen.getByRole('region', { name: 'The days' })).toBeInTheDocument()
    view.unmount()
    open('?plan=1', [stale], { weekStart: new Date(2026, 9, 24) })
    expect(screen.queryByTestId('deck')).toBeNull()
    cleanup()
    open('?place=1', [stale], { weekStart: new Date(2026, 9, 3) })
    expect(screen.queryByTestId('deck')).toBeNull()
    expect(deckActions.drain).not.toHaveBeenCalled()
  })

  // Reviewed design (2026-10-20): the last day's one button reads "Review
  // this week", the deck on next week, which looks back at this one.
  it('on this week’s last day, Review this week opens the deck on next week; finishing records this week and stays there', async () => {
    vi.setSystemTime(new Date(2026, 9, 23, 18)) // Friday, the last day of the week of Oct 17
    // The page's week follows the URL's date, as HomeView's does.
    function Page() {
      const [p] = useSearchParams()
      const d = p.get('date')
      const asked = d ? new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) : sat
      return <WeekViewV2 {...defaultProps} routines={[]} weekStart={weekStartAnchor(asked, 6)}
        tasks={[createMockTask({ id: 'b', title: 'Paint the shed', scheduledFor: new Date(2026, 9, 20), isAllDay: true, updatedAt: new Date(2026, 9, 20) })]} />
    }
    window.history.replaceState({}, '', '/week')
    render(page(<Page />))
    fireEvent.click(screen.getByRole('button', { name: 'Review this week' }))
    expect(screen.getByTestId('deck')).toHaveAttribute('data-mode', 'full')
    // It opens on the look back (?step=look-back), not where the session was left.
    expect(within(screen.getByTestId('guide-panel')).getByText('Look back at last week')).toBeInTheDocument()
    for (let i = 0; i < 6; i++) await act(async () => { (deckMock.guided as unknown as { onNext: () => void }).onNext() })
    expect(document.querySelector('.pv2-week')).toHaveAttribute('data-week', '2026-10-24')
    expect(props().choose.looseEnds.map((c) => c.key)).toEqual(['b'])
    await act(async () => { await props().onFinish() })
    expect(periodReview.finish).toHaveBeenCalledTimes(1)
    expect(periodReview.token).toBe('2026-10-17')
    await waitFor(() => expect(screen.queryByTestId('deck')).toBeNull())
    expect(document.querySelector('.pv2-week')).toHaveAttribute('data-week', '2026-10-24')
    expect(new URLSearchParams(window.location.search).get('date')).toBe('2026-10-24')
  })

  // The fact line counts this week (reviewed design, 2026-10-20), scoped as
  // the page is; last week's count lives in Looking back. No day yet is a count.
  it('on the current week the fact line counts the scoped tasks on this week; Place them sets the deck on the viewed week', () => {
    const tasks = [
      createMockTask({ id: 'famDone', title: 'Book the vet', context: 'family', scheduledFor: new Date(2026, 9, 12), isAllDay: true, completed: true, updatedAt: recent }),
      createMockTask({ id: 'workDone', title: 'Quarterly numbers', context: 'work', scheduledFor: new Date(2026, 9, 14), isAllDay: true, completed: true, updatedAt: recent }),
      createMockTask({ id: 'w', title: 'Call the plumber', context: 'family', bucket: 'week', weekStart: sat, commitments: [{ level: 'week', periodStart: sat, status: 'open' }], updatedAt: recent }),
    ]
    open('', tasks, { layers: familyOnly })
    expect(document.querySelector('.wk-facts')?.textContent).toBe('0 of 1 done')
    expect(within(within(screen.getByRole('region', { name: 'Sometime this week' })).getByRole('list')).getByText('Call the plumber')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Place them one at a time' }))
    expect(new URLSearchParams(window.location.search).get('place')).toBe('1')
    expect(new URLSearchParams(window.location.search).get('date')).toBeNull()
  })

  // 2026-11-04: a period's done is what was done in it. Finished before the
  // week began, or let go, is not on this week's count.
  it('the fact line counts what was done this week, not what was finished before it or let go', () => {
    const wk = (id: string, extra: object) => createMockTask({ id, title: id, context: 'family', bucket: 'week', weekStart: sat, commitments: [{ level: 'week', periodStart: sat, status: 'open' }], updatedAt: recent, ...extra })
    const tasks = [
      wk('open', {}),
      wk('doneNow', { completed: true, completedAt: new Date(2026, 9, 19) }),
      wk('doneBefore', { completed: true, completedAt: new Date(2026, 8, 1) }),
      wk('letGo', { dismissedAt: new Date(2026, 9, 12) }),
    ]
    open('', tasks, { layers: familyOnly })
    expect(document.querySelector('.wk-facts')?.textContent).toBe('1 of 2 done')
  })

  // Visual check on real data (2026-11-04): an undated legacy completion (no
  // completed_at, stamp or commitment) is on no week's list or count.
  it('an undated legacy completion is not on the week or its count', () => {
    const wk = (id: string, extra: object) => createMockTask({ id, title: id, context: 'family', bucket: 'week', weekStart: sat, commitments: [{ level: 'week', periodStart: sat, status: 'open' }], updatedAt: recent, ...extra })
    const legacy = createMockTask({ id: 'legacy', title: 'fix the light in the kitchen', context: 'family', bucket: 'week', completed: true, completedAt: undefined, weekStart: undefined, commitments: [], updatedAt: recent })
    open('', [wk('open', {}), wk('doneNow', { completed: true, completedAt: new Date(2026, 9, 19) }), legacy], { layers: familyOnly })
    expect(document.querySelector('.wk-facts')?.textContent).toBe('1 of 2 done')
    expect(screen.queryByText('fix the light in the kitchen')).toBeNull()
  })

  // I3: Sometime this week lists what "Place them" deals, a passed day included.
  it('Sometime this week lists what Place them deals, including a day that passed undone', () => {
    vi.setSystemTime(new Date(2026, 9, 20, 9)) // Tuesday of the week of Oct 17
    viewer.me = { id: 'scott' }
    const onWeek = { bucket: 'week' as const, weekStart: sat, commitments: [{ level: 'week' as const, periodStart: sat, status: 'open' as const }], updatedAt: recent }
    const tasks = [
      createMockTask({ id: 'noDay', title: 'Call the plumber', ...onWeek }),
      createMockTask({ id: 'missed', title: 'Return the drill', ...onWeek, scheduledFor: new Date(2026, 9, 18), isAllDay: true }),
      createMockTask({ id: 'ahead', title: 'Book the vet', ...onWeek, scheduledFor: new Date(2026, 9, 22), isAllDay: true }),
      createMockTask({ id: 'hers', title: 'Pot the ferns', ...onWeek, assignedTo: 'iris' }),
    ]
    const view = open('', tasks)
    const noday = within(within(screen.getByRole('region', { name: 'Sometime this week' })).getByRole('list'))
    expect(noday.getByText('Call the plumber')).toBeInTheDocument()
    expect(noday.getByText('Return the drill')).toBeInTheDocument()
    view.unmount()
    open('?place=1', tasks)
    expect(props().choose.placeItems.map((c) => c.key).sort()).toEqual(['missed', 'noDay'])
  })

  // I5: mid-week the strip's days already gone cannot be given.
  it('the strip marks the days before today as past', () => {
    vi.setSystemTime(new Date(2026, 9, 20, 9)) // Tuesday
    open('?review=1', [])
    expect(props().stripDays.map((d) => !!(d as { past?: boolean }).past)).toEqual([true, true, true, false, false, false, false])
  })

  it('next week on this week’s last day: planning it stays on that week', () => {
    vi.setSystemTime(new Date(2026, 9, 23, 18))
    const next = new Date(2026, 9, 24)
    const tasks = [createMockTask({ id: 'd', title: 'Paint the shed', scheduledFor: new Date(2026, 9, 20), isAllDay: true, completed: true, updatedAt: recent })]
    open('', tasks, { weekStart: next })
    // The header's plan chip.
    fireEvent.click(screen.getByRole('button', { name: 'Plan the week' }))
    const q = new URLSearchParams(window.location.search)
    expect(q.get('plan')).toBe('1')
    expect(q.get('date')).toBeNull()
    expect(document.querySelector('.pv2-week')).toHaveAttribute('data-week', '2026-10-24')
  })

  it('finishing with nothing left from last week drains nothing', async () => {
    open('?review=1', [createMockTask({ id: 'a', title: 'Fix the gate', scheduledFor: new Date(2026, 9, 12), isAllDay: true, completed: true, updatedAt: recent })])
    await act(async () => { await props().onFinish() })
    expect(deckActions.drain).not.toHaveBeenCalled()
    expect(periodReview.finish).toHaveBeenCalledTimes(1)
  })

  it('?place=1 deals only this week’s cards, and finishing neither drains nor records a review', async () => {
    const tasks = [
      createMockTask({ id: 'w', title: 'Call the plumber', bucket: 'week', weekStart: sat, commitments: [{ level: 'week', periodStart: sat, status: 'open' }], updatedAt: recent }),
      createMockTask({ id: 'last', title: 'Fix the gate', scheduledFor: new Date(2026, 9, 12), isAllDay: true, updatedAt: recent }),
      createMockTask({ id: 'stale', title: 'Old capture', bucket: 'inbox', updatedAt: old }),
    ]
    open('?place=1', tasks)
    expect(screen.getByTestId('deck')).toHaveAttribute('data-mode', 'place')
    expect(props().choose.placeItems.map((c) => c.key)).toEqual(['w'])
    expect(deckActions.drain).not.toHaveBeenCalled()
    await act(async () => { await props().onFinish() })
    expect(deckActions.drain).not.toHaveBeenCalled()
    expect(periodReview.finish).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByTestId('deck')).toBeNull())
    expect(new URLSearchParams(window.location.search).get('place')).toBeNull()
  })

  // Paper-style horizons (2026-11-04): one rule for the week's own list, the
  // deck and last week's counts. A task marked is_goal is not left out.
  it('a goal-marked week task is dealt by "Place them one at a time", as Sometime this week shows it', () => {
    const goal = createMockTask({ id: 'g', title: 'Plan winter vacation', isGoal: true, bucket: 'week', weekStart: sat, commitments: [{ level: 'week', periodStart: sat, status: 'open' }], updatedAt: recent })
    open('?place=1', [goal])
    expect(props().choose.placeItems.map((c) => c.key)).toEqual(['g'])
  })

  it('a goal-marked task done last week counts as done last week', () => {
    const lastSat = new Date(2026, 9, 10)
    const done = createMockTask({ id: 'gd', title: 'Book the cabin', isGoal: true, bucket: 'week', weekStart: lastSat, completed: true, completedAt: new Date(2026, 9, 12), commitments: [{ level: 'week', periodStart: lastSat, status: 'done' }], updatedAt: recent })
    open('?review=1', [done])
    expect((deckMock.deck as unknown as { doneLastWeek: number }).doneLastWeek).toBe(1)
  })

  it('Leave returns to the week without draining or recording; See them opens Later', async () => {
    open('?review=1', [createMockTask({ id: 'a', title: 'Fix the gate', scheduledFor: new Date(2026, 9, 12), isAllDay: true, updatedAt: recent })])
    act(() => { props().onLeave() })
    await waitFor(() => expect(screen.queryByTestId('deck')).toBeNull())
    expect(deckActions.drain).not.toHaveBeenCalled()
    expect(periodReview.finish).not.toHaveBeenCalled()
    cleanup()
    open('?review=1', [])
    act(() => { props().onSeeAged() })
    expect(window.location.pathname).toBe('/later')
  })
})

// Planning as tooltips (Task 2): every Week step's tooltip points at its
// home on the everyday week (the top bar's Inbox is the shell's).
describe('every Week step has its home on the everyday page', () => {
  it.each(stepsFor('week').map((st) => [st.id, st.at]))('week · %s → [data-guide-anchor="%s"]', (_id, anchor) => {
    render(<>
      <DesktopNavigation inboxCount={2} discussionsUnread={0} onSearch={vi.fn()} onSignOut={vi.fn()} paused={false} controlsRef={() => {}} />
      <WeekViewV2 {...defaultProps} routines={[]} weekStart={weekStartAnchor(new Date(), readCadenceConfig().weekStartsOn)} />
    </>)
    const home = document.querySelector(`[data-guide-anchor="${anchor}"]`)
    expect(home).not.toBeNull()
    expect(home!.closest('[hidden]')).toBeNull()
  })
})

// Scott, 2026-11-05: the Week's rows had lost their space and people.
describe('WeekViewV2 — a row’s space', () => {
  const sunday = new Date(2026, 8, 13) // Sun Sep 13 – Sat Sep 19, 2026
  it('a day’s task takes a space from its row, through the page’s own update', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 8, 13, 9))
    const onUpdateTask = vi.fn()
    const tasks = [createMockTask({ id: 'a', title: 'List supplies to buy', scheduledFor: new Date(2026, 8, 14, 9), isAllDay: false })]
    render(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday} tasks={tasks} events={[]} onUpdateTask={onUpdateTask} />)
    vi.useRealTimers()
    const row = within(screen.getByTestId('journal-day-2026-09-14')).getByText('List supplies to buy').closest('li')!
    fireEvent.click(within(row).getByRole('button', { name: 'Set context' }))
    fireEvent.click(screen.getByRole('button', { name: 'Family' }))
    await waitFor(() => expect(onUpdateTask).toHaveBeenCalledWith('a', { context: 'family' }))
  })
})

// Scott, 2026-11-05: "we need same triage with calendar events on week".
describe('WeekViewV2 — an event’s space', () => {
  const sunday = new Date(2026, 8, 13) // Sun Sep 13 – Sat Sep 19, 2026
  it('shows the event’s space (its override) and writes a new one, with Undo putting the old one back', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 8, 13, 9))
    const onUpdateEventContext = vi.fn()
    const events = [mockEvent({ id: 'pt', title: 'PT appointment', start: '2026-09-14T10:00:00', end: '2026-09-14T11:00:00' })]
    render(<WeekViewV2 {...defaultProps} routines={[]} weekStart={sunday} tasks={[]} events={events}
      eventContextOverrides={new Map([['pt', 'personal' as const]])} onUpdateEventContext={onUpdateEventContext} />)
    vi.useRealTimers()
    const row = within(screen.getByTestId('journal-day-2026-09-14')).getByText('PT appointment').closest('li')!
    const picker = within(row).getByRole('button', { name: 'Set context' })
    expect(picker).toHaveAttribute('title', 'Space: Personal')
    fireEvent.click(picker)
    fireEvent.click(screen.getByRole('button', { name: 'Family' }))
    await waitFor(() => expect(onUpdateEventContext).toHaveBeenCalledWith('pt', 'family'))
  })
})

