import { publishViewedDay } from '@/lib/viewedDaySignal'
/**
 * TodayView — works out the day and hands it to the page that draws it:
 * TodayPicture, or LiveDay / LiveStretch while the day is being talked through.
 */
import { useMemo, useCallback, useState, useEffect, useLayoutEffect } from 'react'
import type { Task } from '@/types/task'
import type { CalendarEvent } from '@/hooks/useGoogleCalendar'
import type { Routine, ActionableInstance } from '@/types/actionable'
import type { DaySection } from '@/lib/timeUtils'
import type { TimelineItem } from '@/types/timeline'

import { parseRoutineTimelineId } from '@/lib/today/doseExpansion'
import { useMobile } from '@/hooks/useMobile'
import { useTodayData } from '@/hooks/useTodayData'
import { useScheduleActionsContext } from '@/contexts/ScheduleActionsContext'
import { useDomain } from '@/hooks/useDomain'

import { splitTodayJournal, splitCompletedFocus } from '@/lib/today/journalSplit'
import { CalendarReconnectBanner } from '@/components/home/CalendarReconnectBanner'
import { unhomedRoutines } from '@/lib/week/unhomedRoutines'
import { useWeekInstances } from '@/components/home/week/useWeekInstances'
import { localYmd } from '@/lib/cadence/config'
import { useTimelineHidden } from '@/hooks/useTimelineHidden'
import { pairOf, saidOf } from '@/lib/today/sameThing'
import { hiddenOf } from '@/lib/today/timelineHidden'
import { shortTitle } from '@/lib/today/shortTitle'
import { useSearchParams } from 'react-router-dom'
import { usePlannedDinners } from '@/hooks/usePlannedDinners'
import { plannedMealHref } from '@/lib/mealDayRecipes'
import { useGoogleCalendar } from '@/hooks/useGoogleCalendar'
import { ALL_LAYERS } from '@/lib/domains'

import { DayPrepCard, type PrepActions } from '@/components/today-picture/DayPrepCard'
import { useDayPrep } from '@/hooks/useDayPrep'
import { useTodayOpensOn } from '@/hooks/useTodayOpensOn'
import { SetupAskCard } from '@/components/setup/SetupAskCard'
import { canActOn } from '@/lib/today/cardActions'
import { CardActions } from '@/components/today-picture/CardActions'
import { putPeople, showRoutine } from '@/components/today-picture/putPeople'
import { LiveDay } from '@/components/today-picture/LiveDay'
import { LiveStretch } from '@/components/today-picture/LiveStretch'
import { stretchFrom, type Stretch } from '@/lib/today/stretch'
import { calendarDinner } from '@/lib/today/savedDays'
import { useLiveKids } from '@/hooks/useLiveKids'
import { useRoutineUse } from '@/hooks/useRoutineUse'
import { useLiveTalk } from '@/contexts/LiveTalkContext'
import { TodayPicture, type TodayPictureProps } from '@/components/today-picture/TodayPicture'
import { TodayCarriedRoutines } from './TodayCarriedRoutines'
import { useCarriedRoutines } from '@/hooks/useCarriedRoutines'
import { lateItems } from '@/lib/today/late'
import { doneAnyway } from '@/lib/today/learned'
import { useHideForToday } from '@/components/routine/useHideForToday'
import { splitDayRoutines } from '@/lib/today/dayRoutines'
import { deferredInRoutineIds } from '@/lib/today/deferredRoutines'
import { canOrderTodo, moveTodo, orderTodo } from '@/lib/today/todoOrder'
import { selectUpNext } from '@/lib/today/upNext'
import { pickupConflict, noSchoolReason } from '@/lib/today/noSchool'
import { comingUp } from '@/lib/today/forwardLook'
import { NeedsYourOK } from './NeedsYourOK'
import { useFamilyMembers } from '@/hooks/useFamilyMembers'
import { makeAssigneeFilter } from '@/lib/today/assigneeFilter'
import { weekStartAnchor, readCadenceConfig } from '@/lib/cadence/config'
import { parseSpecials } from '@/lib/today/specials'
import { useUnreviewedCaptures } from '@/hooks/useUnreviewedCaptures'

import { daySentence, type DaySentenceItem } from '@/lib/today/daySentence'
import { displayTitle } from '@/lib/today/displayTitle'
import { effectiveStartTime } from '@/lib/timeUtils'
import { useAssistantLauncher } from '@/contexts/AssistantLaunchContext'
import { useCanvasActivity } from '@/contexts/CanvasActivityContext'
import { todayPreview, markForRow, type TodayPreview } from './todayPreview'
import { readHideRoutines, onHideRoutinesChange } from '@/lib/hideRoutinesSignal'

// ─── Props: identical to TodayScheduleProps ───────────────────────────────────

interface TodayViewProps {
  // View-specific data
  tasks: Task[]
  /** Whose Today this is — focus (task_focus) is per person. */
  userId?: string | null
  events: CalendarEvent[]
  routines?: Routine[]
  /** Every active routine, not only the day's: the Planning sheet lists
   *  weekly routines with no day of their own, which no single day carries. */
  allRoutines?: Routine[]
  dateInstances?: ActionableInstance[]
  onSelectItem: (id: string | null) => void
  loading?: boolean
  /** The task read failed and nothing arrived: say so, never "Nothing chosen yet." */
  tasksLoadFailed?: boolean
  viewedDate: Date
  onDateChange: (date: Date) => void
  // Undo-wrapped handlers from HomeView
  onToggleTask: (taskId: string) => void
  onCompleteRoutine?: (routineId: string, completed: boolean, completedAt?: Date) => void
  // Assignee filter (managed by HomeView) — multi-select union; [] = everyone
  selectedAssignees?: string[]
}

// ─── Component ─────────────────────────────────────────────────────────────────

/** The timed day. */
const TIMED_SECTIONS: DaySection[] = ['earlyMorning', 'morning', 'afternoon', 'evening', 'night']


export function TodayView({
  tasks,
  userId,
  events,
  routines = [],
  allRoutines,
  dateInstances = [],
  onSelectItem,
  onToggleTask,
  onCompleteRoutine,
  loading,
  tasksLoadFailed = false,
  viewedDate,
  onDateChange,
  selectedAssignees,
}: TodayViewProps) {
  useLayoutEffect(() => { publishViewedDay(viewedDate) }, [viewedDate])
  useLayoutEffect(() => () => publishViewedDay(null), [])
  // ── Context ──────────────────────────────────────────────────────────────────
  const isMobile = useMobile()
  const { isConnected: calendarConnected, error: calendarError, isLoading: calendarLoading, isFetching: calendarFetching } = useGoogleCalendar()
  const ctx = useScheduleActionsContext()
  const { familyMembers = [] } = ctx
  // ── Hide-routines toggle (localStorage parity) ────────────────────────────────
  const [hideRoutines, setHideRoutines] = useState<boolean>(() => readHideRoutines())

  useEffect(() => onHideRoutinesChange(setHideRoutines), [])


  // ── Completed-task linger (mobile only) ───────────────────────────────────────
  // On mobile, a checked-off task stays visible (crossed out) for ~60s so the
  // completion registers, then drops off Today to keep the list focused on what's
  // left. Desktop keeps completed items for the whole day. `nowTick` advances on
  // an interval so lingering items expire on their own without a manual refresh.
  const COMPLETED_LINGER_MS = 60_000
  const [nowTick, setNowTick] = useState(() => Date.now())
  useEffect(() => {
    // Ticks on all breakpoints: mobile uses it for completed-task linger,
    // and the Up Next hero uses it to stay minute-fresh everywhere.
    const id = setInterval(() => setNowTick(Date.now()), 15_000)
    return () => clearInterval(id)
  }, [])
  const completedLingerCutoff = isMobile ? nowTick - COMPLETED_LINGER_MS : undefined

  // ── Derived data ─────────────────────────────────────────────────────────────
  // The week Today belongs to. A week placement now names its week, so the
  // "This Week" strip has to say which week it is showing — otherwise a move
  // placed on a week a month out sits on today's strip. Memoized so it stays
  // referentially stable (todayInput depends on it). Fixed for the session's
  // lifetime, same as `todayStart` elsewhere — a week boundary crossed with the
  // tab open is the same edge case a day boundary already is.
  const currentWeekStart = useMemo(
    () => weekStartAnchor(new Date(), readCadenceConfig().weekStartsOn),
    [],
  )
  // The checked layer set — feeds the resolver's rung 4 directly (routines no
  // longer arrive pre-filtered by domain from HomeView).
  const { layers } = useDomain()
  // Every instance touching this week: a flexible routine already placed on
  // one of its days has a home for the week and leaves the sheet's To plan.
  const weekInstances = useWeekInstances(currentWeekStart, 7)
  // A no-school day's school routines, shown anyway — for that day only, on
  // this device (the calendar was wrong, or the kids went in after all).
  const schoolKey = `symphony-school-routines-shown:${localYmd(viewedDate)}`
  const [schoolShownDays, setSchoolShownDays] = useState<Record<string, boolean>>({})
  const schoolShown = useCallback((key: string) => {
    if (key in schoolShownDays) return schoolShownDays[key]
    try { return localStorage.getItem(key) === '1' } catch { return false }
  }, [schoolShownDays])
  const showSchoolRoutines = schoolShown(schoolKey)
  const setShowSchoolRoutines = (on: boolean) => {
    setSchoolShownDays((m) => ({ ...m, [schoolKey]: on }))
    try { if (on) localStorage.setItem(schoolKey, '1'); else localStorage.removeItem(schoolKey) } catch { /* private window: this visit only */ }
  }
  const [dayParams, setDayParams] = useSearchParams()
  const liveTalk = useLiveTalk()
  // Several days at once: a weekend, a trip, a school break (stretch.ts).
  const stretch = liveTalk && dayParams.get('live') === '1' ? stretchFrom(dayParams.get('from'), dayParams.get('to')) : null
  // Which routines the family still does: what the magic timeline shows,
  // those switched off for the old Today list included.
  const routineUse = useRoutineUse(!!liveTalk && !stretch)
  const magicOn = !!liveTalk && !stretch
  const learned = useMemo(() => (magicOn ? doneAnyway(routines, routineUse) : { routines, use: routineUse }), [magicOn, routines, routineUse])
  const todayInput = useMemo(() => ({
    tasks,
    events,
    routines: learned.routines,
    dateInstances,
    viewedDate,
    selectedAssignee: selectedAssignees ?? [],
    hideRoutines,
    layers,
    completedLingerCutoff,
    weekStart: currentWeekStart,
    userId,
    // The same set the Planning dock draws, so the sheet and the dock agree.
    unhomedRoutines: unhomedRoutines(allRoutines ?? routines, { member: selectedAssignees ?? [], prefs: { hideRoutines: false, layers } },
      { weekStart: currentWeekStart, instances: weekInstances }),
    // Cast: EventNote.notes is string|null; TodayDataInput expects string|undefined — structurally compatible at runtime
    eventNotesMap: ctx.eventNotesMap as unknown as Map<string, { notes?: string; assignedTo?: string | null }> | undefined,
    eventContextOverrides: ctx.eventContextOverrides,
    getDomainForCalendar: ctx.getDomainForCalendar,
    showSchoolRoutines,
  }), [tasks, userId, events, learned.routines, routines, allRoutines, dateInstances, viewedDate, selectedAssignees, hideRoutines, layers, completedLingerCutoff,
      currentWeekStart, weekInstances, ctx.eventNotesMap, ctx.eventContextOverrides, ctx.getDomainForCalendar, showSchoolRoutines])

  const data = useTodayData(todayInput)
  // "Keep it until it's done" (Scott, 2026-11-11): a routine's missed
  // occurrence carries onto Today until ticked off or skipped.
  const carriedRoutines = useCarriedRoutines(allRoutines ?? routines, data.isToday)

  // Tonight's dinner beside the week and weather (Scott, 2026-10-14): the
  // meal plan's, the same the kitchen wall shows; else a "Dinner: …"
  // calendar event. It opens the recipe, or the meal plan.
  const plannedDinners = usePlannedDinners(viewedDate, 1)
  const planned = plannedDinners.get(localYmd(viewedDate))
  const viewedKey = localYmd(viewedDate)
  const fromCalendar = planned ? null : calendarDinner(events, viewedKey)
  const dinner = planned
    ? { title: planned.title, href: plannedMealHref(planned) }
    : fromCalendar !== null ? { title: fromCalendar, href: '/meals/plan' } : null
  // "Coming up" under Schedule: open work dated in the seven days after this
  // one (walkthrough 2026-10-02, #28). The page's own filtered tasks, through
  // the same people filter as every row on it — never an unfiltered list.
  const comingUpItems = useMemo(() => {
    const match = makeAssigneeFilter(selectedAssignees ?? [])
    return comingUp(tasks.filter((t) => match(t.assignedTo, t.assignedToAll)), viewedDate)
      .map(item => pickupConflict(events, item, schoolShown('symphony-school-routines-shown:' + localYmd(item.when)))
        ? { ...item, pickupConflict: true } : item)
  }, [tasks, selectedAssignees, viewedDate, events, schoolShown])
  const { getCurrentUserMember } = useFamilyMembers()
  const meId = getCurrentUserMember()?.id ?? null
  // ── Up Next: the single next commitment, highlighted in place. It used to
  // be lifted out of its section into a hero card, which left its home
  // section rendering an empty heading — the timeline read as disassembled.
  const upNext = useMemo(() => {
    if (!data.isToday) return null
    const allItems = data.sectionsOrder.flatMap((s) => data.grouped[s] ?? [])
    return selectUpNext(allItems, new Date(nowTick))
  }, [data, nowTick])
  const upNextId = upNext?.item.id

  // ── New from email: told in the header sentence ("2 new from email").
  // School mail is auto-placed, so a wrong guess can sit on a day unannounced;
  // the review sheet used to catch it. Following the line asks Symphony what
  // came in and where it landed (any fix ends in the change card), and stamps
  // reviewed_at on what it counted so the line goes once it is asked about.
  const { captures: emailCaptures, markReviewed } = useUnreviewedCaptures()
  const { openAssistant } = useAssistantLauncher()
  const askAboutEmail = useCallback(() => {
    const subjects = emailCaptures.map((c) => c.subject?.trim()).filter(Boolean).map((t) => `“${t}”`).join(', ')
    void markReviewed(emailCaptures.map((c) => c.id))
    openAssistant({
      message: `What came in from email${subjects ? ` (${subjects})` : ''}? Tell me what you added and where it landed.`,
      autoSend: true, stayOnPage: true,
    })
  }, [emailCaptures, markReviewed, openAssistant])

  const nowForDisplay = useMemo(() => new Date(nowTick), [nowTick])
  // ── The header sentence (daySentence.ts): the day said back from rules,
  // with new email captures folded in. Empty says nothing; a load says so.
  const sentenceItems = useMemo(() => TIMED_SECTIONS.flatMap((section) => data.grouped[section] ?? []).flatMap((item): DaySentenceItem[] => {
    const start = item.isSubtask ? null : effectiveStartTime(item)
    if (!start) return []
    const kind = item.type === 'event' ? 'event' : item.type === 'task' ? 'task' : 'routine'
    return [{ title: displayTitle(item.title), start, end: item.allDay ? null : item.endTime, kind, completed: item.completed || !!item.skipped }]
  }), [data.grouped])
  const calendarReady = calendarConnected && !calendarError && !calendarLoading && !calendarFetching && layers.size === ALL_LAYERS.size
  const sentence = useMemo(
    () => daySentence({ items: sentenceItems, now: data.isToday ? nowForDisplay : null, emailCount: data.isToday ? emailCaptures.length : 0, calendarReady }),
    [sentenceItems, data.isToday, nowForDisplay, emailCaptures.length, calendarReady],
  )
  const statusLine = loading ? 'Loading the day.' : tasksLoadFailed ? 'Your tasks didn’t load.' : null


  // ── A pending change card, drawn dashed on the day (todayPreview.ts).
  const canvasActivity = useCanvasActivity()
  const { hideForToday } = useHideForToday()
  const { changeSet } = canvasActivity
  const { hidden, setHidden } = useTimelineHidden(userId, localYmd(viewedDate), !!liveTalk)
  const saidPair = useCallback((routineId: string, title: string) => saidOf(hidden, routineId, title), [hidden])
  const liveKids = useLiveKids(familyMembers, localYmd(viewedDate), !!liveTalk && !stretch)
  const { prep: dayPrep, again: prepAgain, working: prepWorking } = useDayPrep(userId, viewedDate, !calendarLoading && !calendarFetching)
  useTodayOpensOn(userId, meId)
  const setLive = (on: boolean) => setDayParams((prev) => { const next = new URLSearchParams(prev); if (on) next.set('live', '1'); else for (const k of ['live', 'from', 'to']) next.delete(k); return next })
  const setRange = (to: Stretch | { day: string }) => setDayParams((prev) => {
    const next = new URLSearchParams(prev)
    if ('day' in to) { next.delete('from'); next.delete('to'); next.set('date', to.day) }
    else { next.set('from', to.from); next.set('to', to.to) }
    return next
  })
  // A prepared line taken to the conversation: said once the day is open for talking.
  const [prepAsk, setPrepAsk] = useState<string | null>(null)
  useEffect(() => {
    if (!prepAsk || !liveTalk || liveTalk.busy) return
    const t = setTimeout(() => { setPrepAsk(null); liveTalk.send(prepAsk) }, 0)
    return () => clearTimeout(t)
  }, [prepAsk, liveTalk])
  const preview: TodayPreview = useMemo(() => todayPreview(changeSet, viewedDate), [changeSet, viewedDate])
  // ── Handler stubs ─────────────────────────────────────────────────────────────
  const handleSelectItem = useCallback((id: string | null) => {
    onSelectItem(id)
  }, [onSelectItem])


  // ── The journal split (journalSplit.ts) ──────────────────────────────
  const journal = useMemo(
    () => splitTodayJournal(data.grouped, { isToday: data.isToday, now: new Date(nowTick), upNextId }),
    [data.grouped, data.isToday, nowTick, upNextId],
  )
  const focusWork = useMemo(() => splitCompletedFocus(journal.focus), [journal.focus])
  // The timed day, all of it — past rows included: the column shows them
  // where they fell, faded, instead of folding them away.
  const timedItems = useMemo(
    () => TIMED_SECTIONS.flatMap((section) => data.grouped[section] ?? []),
    [data.grouped],
  )
  // Who carries each thing on the day column — the same people the list's
  // avatars show, and nothing for an id the household doesn't know.
  const peopleIdsOf = useCallback((item: TimelineItem) => {
    const ids = item.type === 'event'
      ? ctx.eventNotesMap?.get(item.id.replace('event-', ''))?.assignedToAll ?? []
      : item.type === 'task'
        ? item.originalTask?.assignedToAll ?? []
        : item.owners ?? item.originalRoutine?.assigned_to_all ?? []
    return [...new Set([...(item.assignedTo ? [item.assignedTo] : []), ...ids])]
  }, [ctx.eventNotesMap])
  // Nobody named on it: it is the viewer's own.
  const whoOf = useCallback((item: TimelineItem) => {
    const ids = peopleIdsOf(item)
    return ids.length > 0 || !meId ? ids : [meId]
  }, [peopleIdsOf, meId])
  const notHidden = useCallback((item: TimelineItem) => markForRow(preview, item.id) !== 'hidden', [preview])
  const focusActive = useMemo(() => {
    const out = { ...focusWork.active }
    for (const key of Object.keys(out) as DaySection[]) out[key] = (out[key] ?? []).filter(notHidden)
    return out
  }, [focusWork.active, notHidden])
  // Routines leave the grid unless pinned or placed on this day; their time
  // still counts (dayRoutines.ts). A row a change card marks stays where the
  // card can mark it.
  const routineSplit = useMemo(() => splitDayRoutines(timedItems, {
    placed: deferredInRoutineIds(dateInstances, viewedDate),
    keep: (item) => markForRow(preview, item.id) !== undefined,
  }), [timedItems, dateInstances, viewedDate, preview])
  const agendaItems = useMemo(() => [...routineSplit.grid, ...routineSplit.quiet].filter(notHidden), [routineSplit.grid, routineSplit.quiet, notHidden])
  const toggleDayItem = (item: TimelineItem) => {
    if (item.type === 'task') onToggleTask(item.id.replace('task-', ''))
    else if (item.type === 'routine' && onCompleteRoutine) {
      const { routineId, slot } = parseRoutineTimelineId(item.id)
      onCompleteRoutine(slot === null ? routineId : `${routineId}#${slot}`, !item.completed)
    }
  }

  const carriedList: TodayPictureProps['carried'] = (keep) => <TodayCarriedRoutines carried={carriedRoutines.carried.filter(({ routine: r }) => keep({ owners: [...(r.assigned_to ? [r.assigned_to] : []), ...(r.assigned_to_all ?? [])], context: r.context }))} today={nowForDisplay}
    onDone={(c) => { void canvasActivity.run(`Done: “${c.routine.name}”`, () => carriedRoutines.done(c), { ids: [c.routine.id], undo: () => carriedRoutines.undo(c) }) }}
    onSkip={(c) => { void canvasActivity.run(`Skip “${c.routine.name}” this time`, () => carriedRoutines.skip(c), { ids: [c.routine.id], undo: () => carriedRoutines.undo(c) }) }}
    onOpen={(id) => handleSelectItem(`routine-${id}`)} />

  const actionsFor = (item: TimelineItem) => canActOn(item) && <CardActions item={item} people={peopleIdsOf(item)} day={viewedDate} onOpen={handleSelectItem} />

  const prepActions: PrepActions | undefined = userId ? {
    userId, ymd: localYmd(viewedDate), onOpen: handleSelectItem,
    items: [...agendaItems, ...journal.allDayEvents, ...Object.values(focusWork.active).flatMap((l) => l ?? [])],
    onTalk: (line) => { setPrepAsk(`From my prep for ${data.isToday ? 'today' : viewedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}: “${line}” Help me with this.`); if (!liveTalk) setLive(true) },
    onAdd: ctx.onCreateTaskParsed && (async (title) => (await ctx.onCreateTaskParsed!({ title, scheduledFor: data.isToday ? null : viewedDate, isAllDay: true })) !== false),
  } : undefined

  const calendarNote = calendarLoading || (stretch && calendarFetching) ? 'Loading your calendar…' : !calendarConnected || calendarError ? 'I can’t reach your calendar right now, so appointments may be missing.' : null
  // Late work stays on today's list until it is done, moved or let go.
  const withLate = (list: TimelineItem[]) => [...list, ...lateItems(data, [...list, ...agendaItems]).filter(notHidden)]

  if (liveTalk && stretch) {
    return (
      <LiveStretch key={stretch.from} stretch={stretch} base={todayInput} allRoutines={allRoutines ?? routines} talk={liveTalk} calendarNote={calendarNote} whoOf={whoOf} onRange={setRange}
        // The details open on that day, so a tick or a skip there lands on it.
        onSelect={(id, ymd) => { if (ymd) setDayParams((prev) => { const next = new URLSearchParams(prev); next.set('date', ymd); return next }, { replace: true }); handleSelectItem(id) }}
        onDateChange={onDateChange} onClose={() => setLive(false)} />
    )
  }
  if (liveTalk) {
    // The day as saved: LiveDay applies the draft itself, so what moves is drawn moving.
    const sections: DaySection[] = ['allday', 'unscheduled']
    return (
      <LiveDay talk={liveTalk} viewedDate={viewedDate} isToday={data.isToday}
        items={[...routineSplit.grid, ...routineSplit.quiet].filter((i) => !i.originalRoutine?.background)}
        todo={withLate(sections.flatMap((k) => [...(focusWork.active[k] ?? []), ...(focusWork.completed[k] ?? [])]).filter((i) => !i.isSubtask))}
        dinner={dinner?.title}
        magic={{
          userId, members: familyMembers, meId, use: learned.use, tasks,
          allDay: journal.allDayEvents.flatMap((ev) => { const sp = parseSpecials(ev.title); return sp ? [] : [ev.title] }),
          prep: dayPrep ? { day: dayPrep, actions: prepActions, again: prepAgain, working: prepWorking } : null,
          onShowRoutine: ctx.onUpdateRoutine && ((id) => showRoutine(ctx, (allRoutines ?? routines).find((r) => r.id === id))),
          hidden,
          onHide: (items, title, hide) => {
            const things = items.map((i) => hiddenOf(i, localYmd(viewedDate)))
            void setHidden(things, hide)
            if (hide) ctx.onRegisterUndo?.(`“${shortTitle(title)}” is hidden${things.every((t) => t.day === null) ? ' from your timeline' : ' for this day'}`, () => void setHidden(things, false))
          },
          onPair: (kind, p) => {
            const now = pairOf(kind, p.routineId, p.title), other = pairOf(kind === 'apart' ? 'same' : 'apart', p.routineId, p.title)
            const had = hidden.some((h) => h.item === other.item)
            void (async () => { if (had) await setHidden([other], false); await setHidden([now], true) })()
            ctx.onRegisterUndo?.(kind === 'apart' ? `“${shortTitle(p.routine)}” and “${shortTitle(p.title)}” both show` : `“${shortTitle(p.title)}” now counts as “${shortTitle(p.routine)}”`,
              () => void (async () => { await setHidden([now], false); if (had) await setHidden([other], true) })())
          },
          onAdd: ctx.onCreateTaskParsed && (async (title, { day, time }) => {
            const [h, m] = (time ?? '0:0').split(':').map(Number)
            const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m)
            return (await ctx.onCreateTaskParsed!({ title, scheduledFor: at, isAllDay: !time })) !== false
          }),
        }}
        calendarNote={calendarNote} onRange={setRange}
        kids={liveKids} whoOf={whoOf} actionsFor={actionsFor} onSelect={handleSelectItem} onToggleDone={toggleDayItem} onDateChange={onDateChange} onClose={() => setLive(false)}
        onPeople={(item, ids, said) => putPeople(ctx, item, ids, peopleIdsOf(item), said)} />
    )
  }

  // The kids' specials as badges; other all-day things by name.
  const specials = journal.allDayEvents.flatMap((ev) => (parseSpecials(ev.title) ?? []).map((sp) => ({ eventId: ev.id, ...sp, context: ev.context })))
  const otherAllDay = journal.allDayEvents.filter((ev) => !parseSpecials(ev.title)).map((ev) => ({ id: ev.id, title: ev.title, owners: peopleIdsOf(ev), context: ev.context }))
  const sections: DaySection[] = ['allday', 'unscheduled']
  const pictureTodo = orderTodo(sections.flatMap(k => focusActive[k] ?? []))
  // Keep completed items available for undo without putting them in the drag order.
  const finished = sections.flatMap(k => focusWork.completed[k] ?? []).filter(i => !i.isSubtask && notHidden(i))
  return (
    <TodayPicture
      userId={userId} members={familyMembers} meId={meId}
      viewedDate={viewedDate}
      isToday={data.isToday}
      now={nowForDisplay}
      sentence={statusLine}
      calendarState={calendarLoading ? 'loading' : calendarConnected && !calendarError ? 'ready' : 'down'}
      notices={<>{data.isToday && <SetupAskCard userId={userId} members={familyMembers} />}{data.isToday && <NeedsYourOK />}<CalendarReconnectBanner /></>}
      carried={carriedList}
      prep={dayPrep && <DayPrepCard key={viewedDate.toDateString()} prep={dayPrep} actions={prepActions} again={prepAgain} working={prepWorking} />}
      email={!statusLine && sentence.email ? <button type="button" className="today-sentence-link" onClick={askAboutEmail}>{sentence.email}</button> : null}
      schoolOff={data.schoolOff}
      checkSchoolPickup={!showSchoolRoutines && !!noSchoolReason(events, viewedDate)}
      onShowSchool={setShowSchoolRoutines}
      specials={specials}
      otherAllDay={otherAllDay}
      dinner={dinner}
      // Background routines (the quiet bands) are the day's texture, not stops.
      dayItems={agendaItems.filter((i) => !i.originalRoutine?.background)}
      todo={withLate([...pictureTodo, ...finished])}
      comingUp={comingUpItems}
      loading={loading}
      peopleOf={item => peopleIdsOf(item).flatMap(id => familyMembers.find(m => m.id === id) ?? [])}
      whoOf={whoOf} said={saidPair}
      actionsFor={actionsFor}
      onSkipRoutine={(item) => { if (item.originalRoutine) void hideForToday(item.originalRoutine.id, item.title, viewedDate) }}
      onSelect={handleSelectItem}
      onToggleDone={toggleDayItem}
      canMoveTodo={ctx.onReorderTasks ? canOrderTodo : undefined}
      onMoveTodo={(activeId, overId) => { void ctx.onReorderTasks?.(moveTodo(pictureTodo, activeId, overId)) }}
      onOpenTask={(id) => handleSelectItem(`task-${id}`)}
      onDateChange={onDateChange}
      onTalkThrough={() => setLive(true)}
    />
  )
}
