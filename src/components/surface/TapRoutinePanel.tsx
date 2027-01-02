import { useState, useEffect, useMemo } from 'react'
import { useItemDiscussionLabel } from '@/hooks/useItemDiscussionLabel'
import { Trash2 } from 'lucide-react'
import type { Routine, RoutineVisibility, RecurrencePattern } from '@/types/routine'
import type { TargetUnit } from '@/types/actionable'
import type { TaskContext } from '@/types/task'
import type { FamilyMember } from '@/types/family'
import { PanelShell } from './PanelShell'
import { PanelHeader } from './sections/PanelHeader'
import { PanelFacts } from './sections/PanelFacts'
import { PanelActions } from './sections/PanelActions'
import { PanelMedia } from './sections/PanelMedia'
import { PanelNotes } from './sections/PanelNotes'
import { PanelLocation } from './sections/PanelLocation'
import { PanelFooter } from './sections/PanelFooter'
import { TargetSection } from './sections/TargetSection'
import { ContextPicker } from '@/components/triage/ContextPicker'
import { MultiAssigneeDropdown } from '@/components/family'
import { RoutineScheduleEditor } from '@/components/routine/RoutineScheduleEditor'
import { namesDueDays, routineSwitches } from '@/lib/routineUtils'
import { explainRoutine, formatWake, wakeDate, ROUTINE_HIDE_LABELS, type ExplainCtx } from '@/lib/routines/explain'
import { WhereItShows } from '@/components/routine/WhereItShows'
import { useRoutineExplainLens } from '@/components/routine/useRoutineExplainLens'
import { useHideForToday, useSkippedOn } from '@/components/routine/useHideForToday'
import { useCanvasActivity } from '@/contexts/CanvasActivityContext'
import { useActionableInstances, type RescheduleResult } from '@/hooks/useActionableInstances'
import { RoutineStepsSection } from './sections/RoutineStepsSection'
import { PanelAttachments } from './sections/PanelAttachments'
import { ExtractSteps } from '@/components/routine/ExtractSteps'
import { ConceptIcon } from '@/lib/conceptIcons'
import { AssistDrawer } from '@/components/assist/AssistDrawer'
import { useThreadUnread } from '@/hooks/useThreadUnread'
import { useAttachments } from '@/hooks/useAttachments'
import { useRoutineStepChecklist } from '@/hooks/useRoutineStepChecklist'
import { scheduleReadback } from '@/lib/routineReadback'

/** The rule in words plus the next day it comes up ("Monthly, first weekend
 *  (either day) · next: Sat–Sun, Nov 7–8") — the old summary printed the raw
 *  type ("quarterly"), which is how a wrong rule went unnoticed. */
function recurrenceSummary(r: Routine): string {
  return scheduleReadback(r.recurrence_pattern, r.time_of_day ? r.time_of_day.slice(0, 5) : null)
}

/** "Thu Oct 15". */
function dayLabel(d: Date): string {
  return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.toLocaleDateString('en-US', { month: 'short' })} ${d.getDate()}`
}

interface TapRoutinePanelProps {
  routine: Routine
  familyMembers?: FamilyMember[]
  onClose: () => void
  /** An unsaved routine ("New routine"): Save calls this, and closing
   *  without it writes nothing. */
  unsaved?: boolean
  onSave?: () => void
  onRename?: (name: string) => void
  onNotesChange: (next: string) => void
  onContextChange: (context: TaskContext | undefined) => void
  /** Rest (reference) or wake (active). May return false when the write failed. */
  onVisibilityChange: (visibility: RoutineVisibility) => unknown
  /** Persist a wake date for a resting routine (paused_until; null = rest indefinitely). */
  onRestUntilChange?: (pausedUntil: string | null) => unknown
  /** Take the routine off Today (and the week/month grids) without stopping it:
   *  writes show_on_timeline, resolveRoutine's rung 3. Rendered only when
   *  provided, and only while the routine is Active — "off Today" says nothing
   *  about a routine that is resting off everything. */
  onShowOnTodayChange?: (next: boolean) => unknown
  /** The Kiosk switch: take the routine off the kitchen kiosk and the kids'
   *  tablets without stopping it (writes show_on_kiosk). Rendered only when
   *  provided, and only while the routine is Active. */
  onShowOnKioskChange?: (next: boolean) => unknown
  /** "Only on their own tablet" (2026-12-10): off the kitchen kiosk, shown
   *  only on the tablets of the people it is for (writes own_tablet_only).
   *  Rendered only when provided, and only while it is on the kiosk. */
  onOwnTabletOnlyChange?: (next: boolean) => unknown
  /** "Show on the week" (Scott, 2026-11-08): a routine is Today's, on its
   *  days; on, it shows on the Week's grid too (writes show_on_week). */
  onShowOnWeekChange?: (next: boolean) => unknown
  /** Pins it to Today's grid; off, it is on the day's checklist (writes show_on_day_grid). */
  onShowOnDayGridChange?: (next: boolean) => unknown
  /** Background: no row on Today or the kiosk; its time still counts (writes background). */
  onBackgroundChange?: (next: boolean) => unknown
  /** "Keep it until it's done": a missed occurrence carries onto Today (writes keep_until_done). */
  onKeepUntilDoneChange?: (next: boolean) => unknown
  /** The day "Where it shows" and "Hide for today" are about. Defaults to today. */
  viewedDate?: Date
  /** The occurrence the panel was opened from (a day on Week or Routines).
   *  Drives the "<day> only" section; without it, that section is about the
   *  viewed day, and only when the routine is due then. */
  occurrenceDate?: Date
  /** The signed-in person's family-member id, for "I'll do it". */
  selfMemberId?: string | null
  /** Extra context for the explanation (a Step's parent, a lens override). */
  explainCtx?: Partial<ExplainCtx>
  onAssignChange?: (memberIds: string[]) => void
  /** Persist a recurrence/time-of-day change. time is '' (clear) or 'HH:MM'. */
  onScheduleChange?: (pattern: RecurrencePattern, timeOfDay: string) => void | boolean | Promise<void | boolean>
  /** Set/change the routine's location (enables directions). When omitted, the Location section is hidden. */
  onUpdateLocation?: (location: string, placeId?: string) => void
  onClearLocation?: () => void
  /** Delete the routine entirely. Rendered (with an inline confirm) only when provided. */
  onDelete?: () => void
  /** Batch-create steps with instructions (used by document → steps extraction). */
  onAddSteps?: (steps: { name: string; detail?: string }[]) => Promise<unknown> | void
  /** Optional steps (child routines). When all four are provided, the Steps section is rendered. */
  steps?: Routine[]
  onSelectStep?: (step: Routine) => void
  onAddStep?: (name: string) => void
  onReorderSteps?: (writes: { id: string; step_order: number }[]) => void
  /** Refetch after the planning assistant writes (enables the Help-me-plan action). */
  onAssistMutate?: () => void
  /** Open the Discussion on mount (deep link from the Discussions inbox). */
  autoOpenDiscussion?: boolean
  /** Existing routines this one can be tucked into as a step (standalone routines only). */
  moveTargets?: { id: string; name: string }[]
  onMoveInto?: (targetId: string) => void
  /** Persist a daily quantity target (null clears it). Rendered only when the routine has
   *  zero steps — a target belongs on the atom, never on a collection parent. */
  onTargetChange?: (t: { amount: number; unit: TargetUnit } | null) => void
}

export function TapRoutinePanel(props: TapRoutinePanelProps) {
  const { routine, familyMembers = [] } = props
  const assigneeIds = routine.assigned_to_all && routine.assigned_to_all.length > 0
    ? routine.assigned_to_all
    : (routine.assigned_to ? [routine.assigned_to] : [])
  const [editingSchedule, setEditingSchedule] = useState(false)
  const [scheduleDraft, setScheduleDraft] = useState({ recurrencePattern: routine.recurrence_pattern, timeOfDay: (routine.time_of_day ?? '').slice(0, 5) })
  const [savingSchedule, setSavingSchedule] = useState(false)
  const [scheduleError, setScheduleError] = useState(false)
  const saveSchedule = async () => {
    if (savingSchedule) return false
    setSavingSchedule(true); setScheduleError(false)
    try {
      const result = await props.onScheduleChange?.(scheduleDraft.recurrencePattern, scheduleDraft.timeOfDay)
      if (result === false) { setScheduleError(true); return false }
      setEditingSchedule(false)
      return true
    } catch { setScheduleError(true); return false }
    finally { setSavingSchedule(false) }
  }

  const [confirmDelete, setConfirmDelete] = useState(false)
  const [showDirections, setShowDirections] = useState(false)
  const [assistOpen, setAssistOpen] = useState(props.autoOpenDiscussion === true)
  useEffect(() => { if (props.autoOpenDiscussion) setAssistOpen(true) }, [props.autoOpenDiscussion])
  const discussionUnread = useThreadUnread('routine', props.routine.id)
  const discussionLabel = useItemDiscussionLabel('routine', props.routine.id)
  // Two different questions, and they were being answered by one switch: is
  // this routine running at all (Active/Resting), and does a running routine
  // want a row on Today. A bedtime routine everybody knows by heart is still
  // real — it just doesn't need reading back to you (Scott, 2026-09-07).
  const { active: onTimeline, off, kioskOff } = routineSwitches(routine)

  // Where it shows, for the day being viewed — live against the schedule
  // draft while it is open.
  const dayKey = (props.viewedDate ?? new Date()).toDateString()
  const viewedDate = useMemo(() => new Date(dayKey), [dayKey])
  const skipped = useSkippedOn(props.unsaved ? null : routine.id, viewedDate)
  const lens = useRoutineExplainLens()
  const liveRoutine = useMemo<Routine>(() => editingSchedule
    ? { ...routine, recurrence_pattern: scheduleDraft.recurrencePattern, time_of_day: scheduleDraft.timeOfDay ? scheduleDraft.timeOfDay : null }
    : routine, [routine, editingSchedule, scheduleDraft])
  const explanation = useMemo(() => explainRoutine(liveRoutine, {
    date: viewedDate, prefs: lens.prefs, member: lens.member,
    skippedToday: !!skipped, steps: props.steps, familyMembers,
    ...props.explainCtx,
  }), [liveRoutine, viewedDate, lens, skipped, props.steps, familyMembers, props.explainCtx])
  const canHideToday = explanation.today.shows

  // Every write goes through the canvas activity: saving / saved / didn't
  // save, with Undo restoring what was there. The unsaved draft only patches
  // itself, so it writes directly.
  const { run } = useCanvasActivity()
  const { hideForToday, showToday } = useHideForToday()
  const [restDate, setRestDate] = useState('')
  const write = async (fn: () => unknown) => (await fn()) !== false
  const saveRest = (visibility: RoutineVisibility, pausedUntil: string | null) => async () => {
    const a = await write(() => props.onVisibilityChange(visibility))
    if (!a) return false
    if (props.onRestUntilChange) return write(() => props.onRestUntilChange!(pausedUntil))
    return true
  }
  const prior = { visibility: routine.visibility, pausedUntil: routine.paused_until ?? null }
  const restUntil = async (ymd: string | null) => {
    const iso = ymd ? new Date(`${ymd}T00:00:00`).toISOString() : null
    if (props.unsaved) { await saveRest('reference', iso)(); return }
    const wake = ymd ? wakeDate(ymd) : null
    await run(wake ? `Rest "${routine.name}" until ${formatWake(wake)}` : `Rest "${routine.name}"`, saveRest('reference', iso), {
      ids: [routine.id], undo: saveRest(prior.visibility, prior.pausedUntil),
    })
    setRestDate('')
  }
  const wakeNow = async () => {
    if (props.unsaved) { await saveRest('active', null)(); return }
    await run(`Wake "${routine.name}"`, saveRest('active', null), {
      ids: [routine.id], undo: saveRest(prior.visibility, prior.pausedUntil),
    })
  }
  const changeWake = async (ymd: string) => {
    if (!props.onRestUntilChange) return
    const iso = ymd ? new Date(`${ymd}T00:00:00`).toISOString() : null
    if (props.unsaved) { props.onRestUntilChange(iso); return }
    const wake = ymd ? wakeDate(ymd) : null
    await run(wake ? `Wake "${routine.name}" on ${formatWake(wake)}` : `Rest "${routine.name}" with no wake date`,
      () => write(() => props.onRestUntilChange!(iso)),
      { ids: [routine.id], undo: () => write(() => props.onRestUntilChange!(prior.pausedUntil)) })
  }
  const setKioskOff = async (next: boolean) => {
    const fn = props.onShowOnKioskChange
    if (!fn) return
    if (props.unsaved) { fn(!next); return }
    await run(next ? `Take "${routine.name}" off the kiosk` : `Show "${routine.name}" on the kiosk`,
      () => write(() => fn(!next)),
      { ids: [routine.id], undo: () => write(() => fn(next)) })
  }

  const onWeek = !!routine.show_on_week
  const setOnWeek = async (next: boolean) => {
    const fn = props.onShowOnWeekChange
    if (!fn) return
    if (props.unsaved) { fn(next); return }
    await run(next ? `Show "${routine.name}" on the week` : `Take "${routine.name}" off the week`,
      () => write(() => fn(next)),
      { ids: [routine.id], undo: () => write(() => fn(!next)) })
  }

  const onDayGrid = !!routine.show_on_day_grid
  const background = !!routine.background
  const setSwitch = async (fn: ((next: boolean) => unknown) | undefined, next: boolean, label: string) => {
    if (!fn) return
    if (props.unsaved) { fn(next); return }
    await run(label, () => write(() => fn(next)), { ids: [routine.id], undo: () => write(() => fn(!next)) })
  }

  const ownTabletOnly = !!routine.own_tablet_only
  const keepUntilDone = !!routine.keep_until_done
  // How it shows on Today, as one choice (2026-11-11). Hidden is Off
  // (show_on_timeline false: still runs, still on the kiosk); Background has
  // no row but its time counts; On the timeline pins it at its time; Checklist
  // is the default.
  type TodayMode = 'checklist' | 'grid' | 'background' | 'hidden'
  const todayMode: TodayMode = off ? 'hidden' : background ? 'background' : onDayGrid ? 'grid' : 'checklist'
  const todayModes: { id: TodayMode; label: string; hint: string; disabled?: boolean; disabledWhy?: string }[] = [
    // Said as it behaves (dayPlan.ts): a time puts it at that time; a rule
    // naming its days puts it on each of them, untimed; a rule that leaves
    // the day open is offered on Today to choose.
    { id: 'checklist', label: 'Checklist', hint: routine.time_of_day
      ? 'On Today’s checklist at its time, on its days.'
      : namesDueDays(routine.recurrence_pattern)
        ? 'On Today on each day it’s due — no time needed.'
        : 'Offered on Today to choose — it has no set day.' },
    ...(props.onShowOnDayGridChange ? [{ id: 'grid' as const, label: 'On the timeline', hint: 'Always on the timeline at its time, checked off lately or not.',
      disabled: !routine.time_of_day && todayMode !== 'grid', disabledWhy: 'Give it a time first' }] : []),
    ...(props.onBackgroundChange ? [{ id: 'background' as const, label: 'Background', hint: 'No row on Today or the kiosk. Its time still counts against the hours open.' }] : []),
    ...(props.onShowOnTodayChange ? [{ id: 'hidden' as const, label: 'Hidden', hint: 'Off Today and planning. Still runs, and still on the kitchen kiosk.' }] : []),
  ]
  // The writes a mode needs: each of the three flags set to what the mode
  // says — only where it differs, or (Undo, which runs after the change has
  // landed) all of them, so it never reads a stale closure.
  const applyTodayMode = async (to: TodayMode, all = false): Promise<boolean> => {
    const want = { show: to !== 'hidden', grid: to === 'grid', bg: to === 'background' }
    const steps: (() => unknown)[] = []
    if (props.onShowOnTodayChange && (all || want.show === off)) steps.push(() => props.onShowOnTodayChange!(want.show))
    if (props.onBackgroundChange && (all || want.bg !== background)) steps.push(() => props.onBackgroundChange!(want.bg))
    if (props.onShowOnDayGridChange && (all || want.grid !== onDayGrid)) steps.push(() => props.onShowOnDayGridChange!(want.grid))
    for (const step of steps) if (!(await write(step))) return false
    return true
  }
  const setTodayMode = async (to: TodayMode) => {
    if (to === todayMode) return
    const from = todayMode
    const label = { checklist: `“${routine.name}” on Today’s checklist`, grid: `“${routine.name}” always on the timeline`,
      background: `Put “${routine.name}” in the background`, hidden: `Hide “${routine.name}” from Today and planning` }[to]
    if (props.unsaved) { await applyTodayMode(to); return }
    await run(label, () => applyTodayMode(to), { ids: [routine.id], undo: () => applyTodayMode(from, true) })
  }

  // "<day> only": one occurrence changes, the routine does not. Each write
  // goes through the canvas activity with Undo restoring what was there.
  const { skip, undoDone, reschedule, undoReschedule, setOccurrenceAssignee } = useActionableInstances()
  const occurrenceDay = props.occurrenceDate ?? (canHideToday || skipped ? viewedDate : null)
  const occurrenceLabel = occurrenceDay ? dayLabel(occurrenceDay) : ''
  const occurrenceSkipped = !!skipped && !!occurrenceDay && occurrenceDay.toDateString() === viewedDate.toDateString()
  const [movingTo, setMovingTo] = useState<string | null>(null)
  const doItMyself = async () => {
    if (!occurrenceDay || !props.selfMemberId) return
    const self = props.selfMemberId
    let before: string | null = null
    await run(`"${routine.name}" → you, ${occurrenceLabel} only`, async () => {
      const r = await setOccurrenceAssignee('routine', routine.id, occurrenceDay, self)
      if (!r) return false
      before = r.previous
      return true
    }, { ids: [routine.id], undo: async () => (await setOccurrenceAssignee('routine', routine.id, occurrenceDay, before)) !== null })
  }
  const skipOccurrence = async () => {
    if (!occurrenceDay) return
    if (occurrenceSkipped) {
      await run(`Put "${routine.name}" back on ${occurrenceLabel}`, () => undoDone('routine', routine.id, occurrenceDay),
        { ids: [routine.id], undo: () => skip('routine', routine.id, occurrenceDay) })
      return
    }
    await run(`Skip "${routine.name}" on ${occurrenceLabel}`, () => skip('routine', routine.id, occurrenceDay),
      { ids: [routine.id], undo: () => undoDone('routine', routine.id, occurrenceDay) })
  }
  const moveOccurrence = async (ymd: string) => {
    // A typed year arrives a digit at a time ("0002-10-15"): wait for a real one.
    const [y, m, d] = ymd.split('-').map(Number)
    if (!occurrenceDay || !/^\d{4}-\d{2}-\d{2}$/.test(ymd) || y < 2000) { setMovingTo(ymd); return }
    const to = new Date(y, m - 1, d)
    let before: RescheduleResult | null = null
    setMovingTo(null)
    await run(`Move "${routine.name}" to ${dayLabel(to)}, ${occurrenceLabel} only`, async () => {
      before = await reschedule('routine', routine.id, occurrenceDay, to, { dayOnly: true })
      return !!before
    }, { ids: [routine.id], undo: () => (before ? undoReschedule(before) : Promise.resolve(false)) })
  }

  // Today-completion checklist for the steps — same instance keys as the
  // Today collection row, so checking here updates its progress too.
  const { checkedByStep, toggleStep } = useRoutineStepChecklist(props.steps ?? [])

  // Load source document from the parent project (if any)
  const { getAttachments, getSignedUrl, fetchAttachments } = useAttachments()
  useEffect(() => {
    if (routine.project_id) {
      fetchAttachments('project', routine.project_id)
    }
  }, [routine.project_id, fetchAttachments])
  const projectDoc = routine.project_id ? getAttachments('project', routine.project_id)[0] : undefined

  return (
    <PanelShell
      identity={
      <div>
      <PanelHeader
        kind="Routine"
        title={routine.name}
        onTitleChange={(name) => props.onRename?.(name)}
        onClose={props.onClose}
      />
      {/* What the routine IS, as labeled rows (detail pane standard,
          2026-10-19): its schedule, who does it, its life area. */}
      <PanelFacts
        facts={[
          {
            // Schedule (recurrence + time) — the summary, which opens the editor
            id: 'when',
            label: 'When',
            value: props.onScheduleChange
              ? (
                <button
                  type="button"
                  onClick={() => { setScheduleDraft({ recurrencePattern: routine.recurrence_pattern, timeOfDay: (routine.time_of_day ?? '').slice(0, 5) }); setScheduleError(false); setEditingSchedule(true) }}
                  aria-expanded={editingSchedule}
                  aria-label={`Edit schedule: ${recurrenceSummary(routine)}`}
                  className="-ml-1.5 inline-flex min-h-[30px] items-center gap-2 rounded-md px-1.5 text-left text-[14px] text-neutral-800 hover:bg-neutral-100"
                >
                  <span>{recurrenceSummary(routine)}</span>
                  <span className="shrink-0 text-[13px] text-neutral-500">Edit</span>
                </button>
              )
              : <span className="text-neutral-800">{recurrenceSummary(routine)}</span>,
          },
          {
            id: 'who',
            label: 'Who',
            value: familyMembers.length > 0 && props.onAssignChange ? (
              <MultiAssigneeDropdown
                members={familyMembers}
                selectedIds={assigneeIds}
                onSelect={props.onAssignChange}
                size="sm"
                showNames
              />
            ) : null,
          },
          {
            id: 'area',
            label: 'Area',
            value: <ContextPicker value={routine.context ?? undefined} onChange={props.onContextChange} showLabel />,
          },
        ]}
      />
      {props.onScheduleChange && editingSchedule && (
        <div className="mt-3 rounded-xl border border-neutral-200 p-3">
          <p className="mb-3 text-xs text-neutral-500">Repeating schedule. To change just one day, use Set time in that day’s Shelves.</p>
          <RoutineScheduleEditor
            size="sm"
            recurrencePattern={scheduleDraft.recurrencePattern}
            timeOfDay={scheduleDraft.timeOfDay}
            onChange={next => { setScheduleDraft(next); if (props.unsaved) void props.onScheduleChange?.(next.recurrencePattern, next.timeOfDay) }}
          />
          <button
            disabled={savingSchedule}
            onClick={() => { void saveSchedule() }}
            className="mt-3 text-xs font-medium text-neutral-500 hover:text-neutral-700"
          >
            {savingSchedule ? 'Saving…' : 'Save repeating schedule'}
          </button>
          {scheduleError && <p role="alert" className="mt-2 text-sm text-red-600">Could not save the schedule. Your changes are still here; try again.</p>}
        </div>
      )}
      </div>
      }
      act={
      <section className="flex flex-col gap-3">
        {props.onAssistMutate && (
          <PanelActions
            actions={[{
              id: 'discussion',
              label: discussionLabel,
              icon: 'discussion',
              dot: discussionUnread,
              onClick: () => setAssistOpen(true),
            }]}
          />
        )}

        {/* Where it shows, and why — Today, the week, the kiosk. Live while
            the schedule is being edited, so a change says what it will do. */}
        <WhereItShows explanation={explanation} live={editingSchedule || !!props.unsaved} />

        {/* One occurrence only — the every-week fields below stay as they are. */}
        {occurrenceDay && onTimeline && !props.unsaved && (
          <section aria-label={`${occurrenceLabel} only`} className="routine-hide-controls">
            <div className="routine-hide-control">
              <div className="routine-hide-control-text">
                <span className="routine-hide-control-title">{occurrenceLabel} only</span>
                <span className="routine-hide-control-hint">Changes this one day. Every other week stays as it is.</span>
              </div>
              <div className="routine-hide-control-act">
                {props.selfMemberId && (
                  <button type="button" className="canvas-chip" onClick={() => { void doItMyself() }}>I’ll do it</button>
                )}
                <button type="button" className="canvas-chip" onClick={() => { void skipOccurrence() }}>
                  {occurrenceSkipped ? 'Put it back' : 'Skip it'}
                </button>
                {movingTo === null ? (
                  <button type="button" className="canvas-chip" onClick={() => setMovingTo('')}>Another day</button>
                ) : (
                  <input
                    type="date"
                    aria-label={`Move ${occurrenceLabel} to`}
                    autoFocus
                    value={movingTo}
                    onChange={(e) => { if (e.target.value) void moveOccurrence(e.target.value); else setMovingTo('') }}
                    onBlur={() => { if (!movingTo) setMovingTo(null) }}
                    className="rounded-lg border border-neutral-200 px-2 py-1 text-xs text-neutral-600"
                  />
                )}
              </div>
            </div>
          </section>
        )}

        {/* Streamlined (Scott, 2026-11-11: "finish the work of streamlining
            the routines parameters"): how it shows on Today is ONE choice
            (Checklist · At its time · Background · Hidden) instead of three
            switches; where else it shows is two small switches; pausing is
            one row. Same writes as before, each with Undo. */}
        {onTimeline && (props.onShowOnTodayChange || props.onShowOnDayGridChange || props.onBackgroundChange) && (
          <section aria-label="On Today" className="routine-params">
            <p className="routine-params-label" id={`routine-today-${routine.id}`}>On Today</p>
            <div className="routine-params-seg" role="radiogroup" aria-labelledby={`routine-today-${routine.id}`}>
              {todayModes.map((m) => (
                <button key={m.id} type="button" role="radio" aria-checked={todayMode === m.id}
                  disabled={m.disabled} title={m.disabled ? m.disabledWhy : undefined}
                  className={`routine-params-opt${todayMode === m.id ? ' is-on' : ''}`}
                  onClick={() => { void setTodayMode(m.id) }}>{m.label}</button>
              ))}
            </div>
            <p className="routine-params-hint">{todayModes.find((m) => m.id === todayMode)?.hint}</p>
          </section>
        )}

        {onTimeline && (props.onShowOnWeekChange || (props.onShowOnKioskChange && !background) || (props.onOwnTabletOnlyChange && !background && !kioskOff) || props.onKeepUntilDoneChange) && (
          <section aria-label="Also" className="routine-params">
            {props.onShowOnWeekChange && (
              <ParamSwitch label="Show on the week" on={onWeek}
                hint={onWeek ? 'On the week’s grid on its days too.' : 'Only on Today, on its days.'}
                onToggle={() => { void setOnWeek(!onWeek) }} />
            )}
            {props.onShowOnKioskChange && !background && (
              <ParamSwitch label="Kiosk" on={!kioskOff}
                hint={kioskOff ? 'Off the kitchen kiosk and the kids’ tablets.' : 'On the kitchen kiosk and the kids’ tablets when due.'}
                onToggle={() => { void setKioskOff(!kioskOff) }} />
            )}
            {props.onOwnTabletOnlyChange && !background && !kioskOff && (
              <ParamSwitch label="Only on their own tablet" on={ownTabletOnly}
                hint={ownTabletOnly ? 'Off the kitchen kiosk. Only the tablets of the people it’s for show it.' : 'On the kitchen kiosk too.'}
                onToggle={() => { void setSwitch(props.onOwnTabletOnlyChange, !ownTabletOnly, ownTabletOnly ? `Show “${routine.name}” on the kitchen kiosk too` : `Show “${routine.name}” only on their own tablet`) }} />
            )}
            {props.onKeepUntilDoneChange && namesDueDays(routine.recurrence_pattern) && (
              <ParamSwitch label="Keep it until it’s done" on={keepUntilDone}
                hint={keepUntilDone ? 'Missed, it stays on Today (“from Tue”) until you tick it off or skip it.' : 'Missed, it stays on its own day.'}
                onToggle={() => { void setSwitch(props.onKeepUntilDoneChange, !keepUntilDone, keepUntilDone ? `“${routine.name}” stays on its own day` : `Keep “${routine.name}” until it’s done`) }} />
            )}
          </section>
        )}

        {/* Pause: Hide for today (this occurrence) and Rest until… (the whole
            routine, everywhere, wakes on a date), on one row. */}
        <section aria-label="Hide it" className="routine-hide-controls routine-params">
          <p className="routine-params-label">{onTimeline ? 'Pause' : 'Resting'}</p>
          {!onTimeline && (
            <p className="routine-params-hint">
              {explanation.wakesOn
                ? `Asleep everywhere until ${formatWake(explanation.wakesOn)} — it wakes on its own.`
                : 'Asleep everywhere, with no wake date — parked on the Resting shelf.'}
            </p>
          )}
          <div className="routine-hide-control-act">
            {onTimeline && !props.unsaved && (skipped || canHideToday) && (
              <button
                type="button"
                className="canvas-chip"
                onClick={() => { void (skipped ? showToday(routine.id, routine.name, viewedDate) : hideForToday(routine.id, routine.name, viewedDate)) }}
              >
                {skipped ? 'Show today again' : ROUTINE_HIDE_LABELS.today}
              </button>
            )}
            {onTimeline && <span className="routine-params-sub">{ROUTINE_HIDE_LABELS.rest}</span>}
            {(onTimeline || props.onRestUntilChange) && (
              <input
                type="date"
                aria-label={onTimeline ? 'Rest until' : 'Wake automatically on'}
                value={onTimeline ? restDate : (routine.paused_until ? routine.paused_until.slice(0, 10) : '')}
                onChange={e => {
                  if (onTimeline) { setRestDate(e.target.value); return }
                  void changeWake(e.target.value)
                }}
                className="rounded-lg border border-neutral-200 px-2 py-1 text-xs text-neutral-600"
              />
            )}
            {onTimeline ? (
              <button
                type="button"
                className="canvas-chip"
                onClick={() => { void restUntil(restDate || null) }}
                aria-label={restDate ? `Rest until ${formatWake(wakeDate(restDate)!)}` : 'Rest with no wake date'}
              >
                {restDate ? 'Rest' : 'Rest, no date'}
              </button>
            ) : (
              <button type="button" className="canvas-chip" onClick={() => { void wakeNow() }}>
                Wake now
              </button>
            )}
          </div>
          {onTimeline && skipped && <p className="routine-params-hint">Skipped for today only — the routine itself is unchanged.</p>}
        </section>

        {/* A zero-step routine IS the atom — even RhythmPage's always-visible
            "add first step" Steps section counts as zero steps. Once real steps
            exist the target hides; a target belongs on the atom, never a parent. */}
        {props.onTargetChange && (props.steps?.length ?? 0) === 0 && (
          <TargetSection
            bare
            amount={routine.target_amount ?? null}
            unit={routine.target_unit ?? null}
            onChange={props.onTargetChange}
          />
        )}
      </section>
      }
      details={
        <>

      {props.steps && props.onSelectStep && props.onAddStep && props.onReorderSteps && (
        <RoutineStepsSection
          steps={props.steps}
          onSelectStep={props.onSelectStep}
          onAddStep={props.onAddStep}
          onReorderSteps={props.onReorderSteps}
          checkedByStep={checkedByStep}
          onToggleStep={(s) => void toggleStep(s)}
        />
      )}

      {props.onUpdateLocation && props.onClearLocation && (
        <section>
          {routine.location && (
            <button
              onClick={() => setShowDirections((v) => !v)}
              aria-expanded={showDirections}
              className="mb-2 px-3 py-1.5 rounded-lg text-[15px] font-medium bg-neutral-100 text-neutral-700 hover:bg-neutral-200 transition-colors"
            >
              <ConceptIcon name="location" decorative /> Directions {showDirections ? '▾' : '▸'}
            </button>
          )}
          <PanelLocation
            location={routine.location ?? undefined}
            locationPlaceId={routine.location_place_id ?? undefined}
            title={routine.name}
            showDirections={showDirections}
            onUpdateLocation={props.onUpdateLocation}
            onClearLocation={props.onClearLocation}
          />
        </section>
      )}

      <PanelNotes
        key={routine.id}
        label="Notes"
        notes={routine.description ?? undefined}
        onChange={props.onNotesChange}
      />

      {/* Photos & Files — the PT sheet, exercise photos, any source doc */}
      <PanelAttachments entityType="routine" entityId={routine.id} />

      {/* Attached document → proposed steps (AI proposes, your tap writes) */}
      {props.onAddSteps && (
        <ExtractSteps routine={routine} onAddSteps={props.onAddSteps} />
      )}

      {(routine.image_url || projectDoc) && (
        <section>
          <PanelMedia
            imageUrl={routine.image_url}
            sourceDoc={projectDoc ? {
              fileName: projectDoc.fileName,
              onOpen: async () => {
                const url = await getSignedUrl(projectDoc.storagePath)
                if (url) window.open(url, '_blank', 'noopener')
              },
            } : undefined}
          />
        </section>
      )}

      {/* Fold this routine into an existing one as a step — the interface
          for "these belong together" without creating anything new. */}
      {props.onMoveInto && props.moveTargets && props.moveTargets.length > 0 && (
        <div className="px-1 pb-3 flex items-center gap-2">
          <label htmlFor="move-into" className="text-xs text-neutral-500 whitespace-nowrap">
            Make this a step of
          </label>
          <select
            id="move-into"
            value=""
            onChange={e => { if (e.target.value) props.onMoveInto!(e.target.value) }}
            className="min-w-0 flex-1 rounded-lg border border-neutral-200 bg-white px-2 py-1.5 text-[15px] text-neutral-700"
          >
            <option value="">Choose a routine…</option>
            {props.moveTargets.map(t => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
      )}

      {props.onDelete && (
        <div className="px-1 pb-2">
          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <span className="text-[15px] text-neutral-600">Delete this routine and its history?</span>
              <button type="button" onClick={props.onDelete}
                className="text-[15px] font-medium text-white bg-red-500 hover:bg-red-600 rounded-lg px-3 py-1.5">
                Delete
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)}
                className="text-[15px] font-medium text-neutral-500 hover:text-neutral-700 px-2 py-1.5">
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-2 text-[15px] font-medium text-neutral-600 hover:text-red-600">
              <Trash2 className="w-4 h-4" /> Delete routine
            </button>
          )}
        </div>
      )}

      {/* Explicit save affordance — edits persist as you make them, but a
          panel with no button reads as "did that stick?" */}
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-xs text-neutral-400">
          {props.unsaved ? 'Not saved yet — closing discards it' : editingSchedule ? 'Save to apply the repeating schedule' : 'Other changes save as you edit'}
        </span>
        <button
          type="button"
          disabled={savingSchedule}
          onClick={async () => { if (props.unsaved && props.onSave) { props.onSave(); return }; if (editingSchedule && !(await saveSchedule())) return; props.onClose() }}
          className="rounded-xl bg-[var(--color-primary-500,#3d5a44)] px-4 py-2 text-[15px] font-medium text-white
                     hover:opacity-90 transition-opacity"
        >
          Save & close
        </button>
      </div>

        </>
      }
      footer={
      <PanelFooter
        createdAt={new Date(routine.created_at)}
        updatedAt={new Date(routine.updated_at)}
      />
      }
    >
      {assistOpen && (
        <AssistDrawer
          item={{
            id: routine.id,
            title: routine.name,
            kind: 'routine',
            notes: routine.description ?? null,
          }}
          // A routine already carries the derived scope on its row.
          discuss={{ type: 'routine', id: routine.id, title: routine.name, scope: routine.scope }}
          onClose={() => setAssistOpen(false)}
          onMutate={props.onAssistMutate}
        />
      )}
    </PanelShell>

  )
}

/** One small labelled switch for the routine's "Also" settings. */
function ParamSwitch({ label, on, hint, onToggle }: { label: string; on: boolean; hint: string; onToggle: () => void }) {
  return (
    <div className="routine-param">
      <div className="routine-param-text">
        <span className="routine-param-title">{label}</span>
        <span className="routine-params-hint">{hint}</span>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onToggle}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${on ? 'bg-primary-600' : 'bg-neutral-300'}`}>
        <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${on ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
      </button>
    </div>
  )
}
