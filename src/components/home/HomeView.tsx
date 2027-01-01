import { keepsWeekView } from '@/lib/week/keepsWeekView'
import { currentWeekCleanup, weekRangeFromParams, weekStartParam } from '@/lib/week/weekStartParam'
import { useWeekRollover } from '@/hooks/useWeekRollover'
import { useLocation, useSearchParams } from 'react-router-dom'
import { Suspense, useState, useMemo, useCallback, useEffect, useRef } from 'react'
import { useCadenceConfig, readCadenceConfig, weekStartAnchor } from '@/lib/cadence/config'
import type { HomeViewType } from '@/types/homeView'
import type { Task } from '@/types/task'
import type { Project } from '@/types/project'
import type { CalendarEvent } from '@/hooks/useGoogleCalendar'
import type { Routine, ActionableInstance } from '@/types/actionable'
import { useScheduleActionsContext } from '@/contexts/ScheduleActionsContext'
import { filterEventsForLayers, filterTasksForLayers } from '@/lib/today/domainFilter'
import { dedupeCalendarEvents } from '@/lib/calendar/dedupeEvents'
import { domainById } from '@/lib/domains'
import { useHomeView } from '@/hooks/useHomeView'
import { useUndo } from '@/hooks/useUndo'
import { useDomain } from '@/hooks/useDomain'
import { useAssigneeFilter } from '@/hooks/useAssigneeFilter'
import { makeAssigneeFilter } from '@/lib/today/assigneeFilter'
import { lazyPrefetched } from '@/lib/lazyWithRetry'

// Today is the page people open; the others come just after it.
const WeekViewV2 = lazyPrefetched(() => import('./week/WeekViewV2').then((m) => ({ default: m.WeekViewV2 })))

import { findTaskById } from '@/lib/findTaskById'
import { sundayOfWeek } from '@/lib/weekHelpers'
import { TodayView } from '@/components/schedule/TodayView'
import { UndoToast } from '@/components/undo/UndoToast'

interface HomeViewProps {
  tasks: Task[]
  /** Whose day this is — focus (task_focus) is per person. */
  userId?: string | null
  events: CalendarEvent[]
  routines: Routine[]
  allActiveRoutines: Routine[]
  projects: Project[]
  dateInstances: ActionableInstance[]
  selectedItemId: string | null
  onSelectItem: (id: string | null) => void
  loading?: boolean
  /** The task read failed and nothing arrived — Today says so instead of
   *  drawing an empty day. */
  tasksLoadFailed?: boolean
  /** The tasks hook's refetch, for Try again. */
  onRetryTasks?: () => void
  viewedDate: Date
  onDateChange: (date: Date) => void
  bothPanelsOpen?: boolean
  /** Opens the plan-from-paper flow (photo of a written plan → placed tasks). */
  /** Pin this mount to one sub-view, ignoring useHomeView. The Week bench
   *  (`/week`) mounts HomeView with fixedView="week" — its own route, not a
   *  switcher state (the D/W/M switcher died with the analog-planning pivot). */
  fixedView?: HomeViewType
  /**
   * Register an undo with the HOST's stack instead of this component's own.
   *
   * Both this component and `HomeViewContainer` own a `useUndo()` and both
   * used to render an `UndoToast`, so a single routine completion — which the
   * container's ScheduleActions already registers — pushed to two independent
   * stacks and raised TWO Undo notifications (S3-12, seen live 2026-09-24).
   * Given this, the second stack goes unused and no second toast is drawn;
   * a double push then lands in one stack, where the later one replaces the
   * earlier, which is one notification.
   */
  registerUndo?: (message: string, undo: () => void) => void
}

export function HomeView({
  tasks,
  userId,
  events,
  routines,
  allActiveRoutines,
  dateInstances,
  onSelectItem,
  loading,
  tasksLoadFailed,
  viewedDate,
  onDateChange,
  fixedView,
  registerUndo,
}: HomeViewProps) {
  const ctx = useScheduleActionsContext()
  const { currentView: hookView } = useHomeView()
  const currentView = fixedView ?? hookView
  const { currentAction, pushAction: ownPushAction, executeUndo, dismiss } = useUndo()
  const pushAction = registerUndo ?? ownPushAction
  const { layers, soleDomain } = useDomain()

  // Filter tasks, routines, projects, and events by the checked layer set.
  // Task scoping lives in filterTasksForLayers (shared with the Time-block
  // grid, which is launched from this page and must show the same day): an
  // item shows iff the layer its context maps to is checked — untagged items
  // are the Unsorted layer, not "everywhere". Life area only — never who
  // owns or is assigned the item; that is the assignee filter's job.
  const filteredTasks = useMemo(
    () => filterTasksForLayers(tasks, layers),
    [tasks, layers])

  // Calendar events are layer-filtered like tasks. An event's context is
  // resolved (manual override → calendar→domain mapping → Unsorted). The
  // checked layers show their own events; an unmapped calendar sits in
  // Unsorted until mapped. This stops e.g. work-calendar events leaking into
  // the Family/Personal views.
  // dedupe FIRST, then filter by layer: the same meeting synced to two
  // calendars arrives twice, and every surface fed by `filteredEvents`
  // (Today, This Week, Month, the river) would otherwise have to remember to
  // collapse it. computeTodayData did remember, which is why the duplicates
  // stayed invisible until /week rendered the same data without it and showed
  // every school day and every dinner twice in overlapping lanes.
  const filteredEvents = useMemo(
    () => filterEventsForLayers(dedupeCalendarEvents(events), layers, {
      eventContextOverrides: ctx.eventContextOverrides,
      getDomainForCalendar: ctx.getDomainForCalendar,
      eventNotesMap: ctx.eventNotesMap,
    }),
    [events, layers, ctx.eventContextOverrides, ctx.getDomainForCalendar, ctx.eventNotesMap])

  // Assignee filter state — persisted, and defaulting to EVERYONE.
  //
  // This used to seed `[currentUserMemberId]` on a first-ever load. Two people
  // in one household therefore opened the same day and saw two different
  // agendas: a family routine assigned to Ella was simply absent from Scott's
  // Today, from a row he could already fetch. Worse, `makeAssigneeFilter(['me'])`
  // returns false for an UNASSIGNED item (only the pseudo-id 'unassigned'
  // matches those), so the default also swallowed every unclaimed household
  // task and routine — the ones most likely to be dropped.
  //
  // The household's day is the default view; narrowing to one person is a lens
  // you reach for. The key is rotated to -v2 so the browsers that already
  // stored a self-filter under the old key adopt the new default once; an
  // explicit choice made after that is stored and wins.
  // The lens is shared with the Today pin (useAssigneeFilter), so both narrow
  // rows and counts identically.
  const [selectedAssignees] = useAssigneeFilter()

  // The week draws events through the same people filter as Today (an event's
  // people live on its note). Tasks are narrowed inside the week, which also
  // needs the whole list for lookups.
  const weekEvents = useMemo(() => {
    if (selectedAssignees.length === 0) return filteredEvents
    const match = makeAssigneeFilter(selectedAssignees)
    return filteredEvents.filter((event) => {
      const note = ctx.eventNotesMap?.get(event.google_event_id || event.id)
      return match(note?.assignedTo, note?.assignedToAll)
    })
  }, [filteredEvents, selectedAssignees, ctx.eventNotesMap])

  const selectedAssigneeForSchedule = useMemo(() => {
    if (selectedAssignees.length === 0) return null
    if (selectedAssignees.length === 1) return selectedAssignees[0]
    return null
  }, [selectedAssignees])

  // Week view state. Anchored to the user's "Week starts on" (Settings →
  // Planning Rhythm), which every other week reader already honours through
  // weekStartAnchor — the grid was the one place still hardcoded to Monday
  // (since 2026-02), so a Sunday setting silently did nothing here while the
  // task buckets it placed into moved.
  const { config: cadenceConfig } = useCadenceConfig()
  const weekStartsOn = cadenceConfig.weekStartsOn
  const [weekStart, setWeekStart] = useState(() => weekStartAnchor(new Date(), readCadenceConfig().weekStartsOn))
  // How many days /week draws from weekStart. 7 is the week; the masthead's
  // presets and custom start/end set fewer. A range is a VIEW, never a bucket
  // — it changes what is drawn and writes nothing (Scott, 2026-09-06: the
  // time-block overlay's range picker moved here and the overlay went).
  const location = useLocation()
  const [, setSearchParams] = useSearchParams()
  const [rangeDays, setRangeDays] = useState(7)
  // Set by goToWeek: the run it just wrote into the URL is
  // already on screen, so re-deriving it would only redo what the reader just did.
  const selfWeekNav = useRef(false)
  /**
   * Page the week — and put it in the URL (S2-25).
   *
   * `weekStart` lived only in this component's state, so the week you paged to
   * existed nowhere durable: reload, or open a task and come back, and /week
   * re-derived the week from `new Date()` and returned you to this one
   * ("Assign a week, reload Week → Week reloads to September"). `?start=` is
   * already READ on arrival, so writing it makes reload, Back and Forward all
   * land where you were — the same contract `/month` got in S2-16.
   *
   * A weekend or a custom run also writes its `range` and `days` — `start`
   * alone would reopen it as the full week around that day.
   */
  const goToWeek = useCallback((weekAnchor: Date, viewed: Date = weekAnchor) => {
    setWeekStart(weekAnchor)
    onDateChange(viewed)
    const next = weekStartParam(fixedView, rangeDays, location.search, weekAnchor, readCadenceConfig().weekStartsOn, new Date())
    if (!next) return
    selfWeekNav.current = true
    setSearchParams(next, { replace: false })
  }, [onDateChange, fixedView, rangeDays, location.search, setSearchParams])

  const onDateChangeRef = useRef(onDateChange)
  const viewedDateRef = useRef(viewedDate)
  useEffect(() => {
    onDateChangeRef.current = onDateChange
    viewedDateRef.current = viewedDate
  })
  // Arriving at /week — from the navigation's Week menu or anywhere else —
  // opens the seven-day week unless the link names a shorter run
  // (?range=weekend | three) or a specific week (?start=YYYY-MM-DD, from a
  // planning nudge naming a week that isn't the current one), or carries the
  // exact run paged to (?start=…&range=…&days=N). Keyed on the
  // navigation itself, so choosing "Weekend" twice, or "Open week page"
  // after a weekend, re-applies.
  const previousWeekLocation = useRef<{ pathname: string; search: string } | null>(null)
  useEffect(() => {
    const keepView = keepsWeekView(previousWeekLocation.current, location)
    previousWeekLocation.current = { pathname: location.pathname, search: location.search }
    if (selfWeekNav.current) { selfWeekNav.current = false; return }
    if (fixedView !== 'week' || keepView) return
    // A link that names the current week ("Open week 41 →") arrives as the
    // bare page, so the page keeps showing the current week after it ends.
    const clean = currentWeekCleanup(location.search, readCadenceConfig().weekStartsOn, new Date())
    if (clean) { setSearchParams(clean, { replace: true }); return }
    const range = weekRangeFromParams(new URLSearchParams(location.search), readCadenceConfig().weekStartsOn, new Date())
    setWeekStart(range[0])
    setRangeDays(range.length)
    // The event fetch follows viewedDate (its week and the next); a weekend
    // chosen on a Sunday sits in next week, so move it along when needed.
    if (sundayOfWeek(viewedDateRef.current).getTime() !== sundayOfWeek(range[0]).getTime()) {
      onDateChangeRef.current(range[0])
    }
  }, [fixedView, location.key, location.pathname, location.search, setSearchParams])

  // Left open on the current week, the page moves on when the week ends.
  useWeekRollover(weekStart, rangeDays === 7, fixedView === 'week', useCallback((next: Date) => {
    setWeekStart(next)
    onDateChangeRef.current(next)
  }, []))

  // Changing the setting re-anchors the week on screen. Without this the view
  // keeps whatever the initial state captured until a remount, so the setting
  // appears not to work at the exact moment you change it. Only on a real
  // CHANGE: on mount it would re-anchor a weekend back to the week's start.
  const prevWeekStartsOn = useRef(weekStartsOn)
  useEffect(() => {
    if (prevWeekStartsOn.current === weekStartsOn) return
    prevWeekStartsOn.current = weekStartsOn
    setWeekStart((prev) => weekStartAnchor(prev, weekStartsOn))
    setRangeDays(7)
  }, [weekStartsOn])

  // Wrap callbacks with undo functionality
  const handleToggleTaskWithUndo = useCallback((taskId: string) => {
    // Read the prior state from the FULL task list, not `filteredTasks`:
    // carried-over / overdue items are excluded from the today list, so looking
    // them up there returned undefined and mislabeled the toast. And through
    // the shared nested lookup, not a flat `.find` — per-person items are
    // SUBTASKS, so a flat scan missed them exactly the same way, and `toggleTask`
    // (which this has to agree with) has always walked the nesting.
    const task = findTaskById(tasks, taskId)
    const wasCompleted = task?.completed ?? false
    const result = ctx.onToggleTask(taskId)
    // Undo sets the EXPLICIT prior state via updateTask — it must NOT call
    // onToggleTask again. `toggleTask` derives the next value from a snapshot of
    // `tasks` captured when this handler was built (still showing the task as
    // incomplete), so a second toggle would re-complete it instead of reverting
    // — the "undo does nothing" bug. Writing `completed` explicitly is immune to
    // that stale closure.
    // Only once it saved: a failed write has already rolled the row back and
    // said so, and "Task completed · Undo" beside that would be a false claim.
    void Promise.resolve(result).then((ok) => {
      if (ok === false) return
      pushAction(
        wasCompleted ? 'Task marked incomplete' : 'Task completed',
        () => ctx.onUpdateTask?.(taskId, { completed: wasCompleted })
      )
    })
  }, [tasks, ctx.onToggleTask, ctx.onUpdateTask, pushAction])


  // Routines and events have NO wrapper here. `useScheduleActions` awaits the
  // instance write and registers the one named confirmation itself ("Completed
  // \u201cSchool run\u201d"); a wrapper around it announced a second, generic one
  // before the write had even been attempted, so one gesture produced two Undo
  // notifications and the first of them could be a lie (Codex review,
  // 2026-09-24). A task still needs its wrapper: `onToggleTask` registers
  // nothing, and its Undo has to write the explicit prior state.

  const renderContent = () => {
    if (currentView === 'week') {
      return (
        <>
          <WeekViewV2
            tasks={filteredTasks}
            events={weekEvents}
            // Unfiltered, for the tiles' universal counts only.
            densityTasks={tasks}
            densityEvents={events}
            routines={allActiveRoutines}
            dateInstances={dateInstances}
            weekStart={weekStart}
            dayCount={rangeDays}
            // A range start is wherever the range starts: stepping moves the
            // run by its own length, so a weekend stays a weekend and a
            // custom Thu–Wed week stays Thu–Wed.
            onWeekChange={(d) => goToWeek(d)}
            selectedAssignee={selectedAssigneeForSchedule}
            selectedAssignees={selectedAssignees}
            layers={layers}
            onSelectItem={onSelectItem}
            onUpdateTask={ctx.onUpdateTask ?? (() => {})}
            onUpdateRoutine={ctx.onUpdateRoutine ?? (() => {})}
            onUpdateEvent={ctx.onUpdateEvent}
            onPushRoutine={ctx.onPushRoutine}
            pushAction={pushAction}
            onReorderTasks={ctx.onReorderTasks}
            eventNotesMap={ctx.eventNotesMap}
            eventContextOverrides={ctx.eventContextOverrides}
            getDomainForCalendar={ctx.getDomainForCalendar}
            onAssignEventAll={ctx.onAssignEventAll}
            onUpdateEventContext={ctx.onUpdateEventContext}
          />
        </>
      )
    }

    // Today view uses TodayView — it reads most props from context
    return (
      <TodayView
        tasks={filteredTasks}
        userId={userId}
        allRoutines={allActiveRoutines}
        events={filteredEvents}
        // Domain-UNfiltered on purpose: TodayView's own pipeline applies
        // layer scoping via resolveRoutine (rung 4), reading `layers` from
        // useDomain() itself.
        routines={routines}
        dateInstances={dateInstances}
        onSelectItem={onSelectItem}
        onToggleTask={handleToggleTaskWithUndo}
        onCompleteRoutine={ctx.onCompleteRoutine}
        loading={loading}
        tasksLoadFailed={tasksLoadFailed}
        viewedDate={viewedDate}
        onDateChange={onDateChange}
        selectedAssignees={selectedAssignees}
      />
    )
  }

  // Subtle domain background tint — only when exactly one real domain is checked.
  const tint = soleDomain ? domainById(soleDomain).bgClass : ''

  // Today and the week each draw their own sky and heading; on desktop the
  // shell scrolls the page, and a phone keeps this scroller.
  return (
    <div className={`relative flex flex-col h-full transition-colors duration-500 ${tint}`}>
      <div className="flex-1 overflow-y-auto md:overflow-y-visible">
        <Suspense fallback={null}>{renderContent()}</Suspense>
      </div>

      {/* Only when nobody above is showing one. Two mounted at once is how a
          single completion produced two Undo notifications. */}
      {!registerUndo && (
        <UndoToast
          action={currentAction}
          onUndo={executeUndo}
          onDismiss={dismiss}
        />
      )}
    </div>
  )
}
