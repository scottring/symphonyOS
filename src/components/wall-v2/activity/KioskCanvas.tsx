import { useKitchenDay } from '@/hooks/useKitchenDay'
// The household kiosk as an activity canvas (conversational canvas, slice 7).
//
//   top band   clock + date  |  YOU ARE IN · the activity  |  weather · Household
//   stage      the one activity on screen; when cooking or timers are held
//              behind another activity, the held column sits at its left
//   bottom bar Home · Back · held chips · Call · Groceries · Recipes · More ·
//              Tell Symphony · NEXT
//
// The live wall (v1 data) draws Kitchen wall v2:
// a top band (clock · date · weather · the moment), the stage, and the
// conversation dock (KioskDock) as the only bottom bar; More takes the
// stage's side column in place (KioskMorePanel). The frame above is the
// slice-7 canvas, kept for the design previews.
//
// Layout follows the approved kiosk boards (Kiosk-Frame and the eleven
// activity boards) in the wall's own themes: light by default, the warm dark
// view when the wall is switched to it (More → Dark view).
//
// The band and bar never move; only the stage recomposes. Presentation and
// orchestration only: the Shell owns data, permissions and writes, and hands
// in rows that are already filtered for a shared display (family context;
// one adult's own tasks dropped by wallTodayRows). Nothing here adds a query.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, Home, Map as MapIcon, ChevronRight, Timer, Phone, ShoppingCart, ChefHat, MoreHorizontal, X, Mic, MicOff, CalendarDays, BookOpen, Calculator, Zap, GraduationCap, Utensils, StickyNote, Plus, MessageCircleHeart, Star, Lightbulb } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { FamilyMember } from '@/types/family'
import type { WallMoment } from '@/lib/wall/wallMoment'
import type { WallTodayRow, WallChecklist } from '@/lib/wall/wallMomentsModel'
import type { KidRow } from '@/lib/wall/kidDayModel'
import type { KioskScreen } from '@/lib/wall/activity/kioskScreen'
import type { ComingUpRow } from '../wallStrip'
import type { MomentKid, MomentHandoff } from '../moments/momentTypes'
import { usePlaceOrDefault } from '@/hooks/usePlace'
import { useSceneryPreferences } from '@/hooks/useSceneryPreferences'
import { sceneryArt } from '@/components/place/panoramas'
import {
  currentStage, heldChips, kioskPlaceWithHold, servesFactor, showsHeldColumn,
} from '@/lib/wall/activity/kioskActivity'
import type { KioskStage } from '@/lib/wall/activity/kioskActivity'
import { kioskComposition, nextCommitment } from '@/lib/wall/activity/kioskCompose'
import { buildDeparture, type BedtimeGrid } from '@/lib/wall/activity/kioskRoutines'
import { proposeGroceries, linesToAdd, linesToRetry, type GroceryLine, type GroceryLineResult } from '@/lib/wall/activity/groceryProposal'
import { soonestTimer, isTimerDone } from '@/lib/wall/activity/kioskTimers'
import { doneAnnouncement, finishedLive } from '@/lib/wall/activity/kioskAlarm'
import { speechFor } from '@/lib/wall/voice/wallVoiceActions'
import { isIngredientLine, scaledLine, cookingSteps } from '@/lib/wall/activity/cookingModel'
import type { KioskCommand } from '@/lib/wall/activity/kioskCommands'
import type { PushPreset } from '../WallV2ItemActionSheet'
import type { KioskActivity } from './useKioskActivity'
import { useCookingRecipe } from './useCookingRecipe'
import { TellSymphonyPill, type WallVoice } from './KioskTellSymphony'
import { useTellSymphony, type ListenerPreview } from './useTellSymphony'
import { KioskDock, KioskMorePanel, type DockPlace, type MoreTile } from './KioskDock'
import { dockCopy } from '@/lib/wall/activity/dockCopy'
import { talkUsesBand } from '@/lib/wall/wallTalk'
import { localYmd } from '@/lib/cadence/config'
import { WallConversation, WallTalkLead, WallTalkStage, type WallTalkWeek } from './WallTalk'
import { KitchenRecipe, type DinnerMenu } from './KitchenRecipe'
import { isMeal } from '@/lib/wall/activity/kitchenDay'
import { KitchenFocus } from './KitchenFocus'
import { KioskHome } from './KioskHome'
import type { KioskHomeV1Props } from './kioskHomeTypes'
import { greeting } from '@/lib/home/bearings'
import { KioskWallHome } from './KioskWallHome'
import { WallDayPath } from './WallDayPath'
import { readTodayLook } from '@/lib/today/todayLook'
import { wallHome } from '@/lib/wall/activity/wallBoard'
import { houseTodo, overviewCalendar, overviewComing, overviewToday } from '@/lib/wall/activity/overview'
import { schoolOwns, schoolTodo } from '@/lib/wall/school/schoolTodo'
import type { WallDayData } from '@/hooks/useWallData'
import { DINNER_ROW, wallDayRows } from '@/lib/wall/activity/wallDay'
import { useDragScroll } from './useDragScroll'
import { KioskPaged } from './KioskPaged'
import {
  BedtimeStage, CookingStage, DepartureStage, DinnerStage, GroceriesStage, HeldColumn, TimerList, type KioskDinner,
} from './KioskStages'
import { WallV2PhoneScreen, type PhoneFixture } from '../WallV2PhoneScreen'
import { MathStage } from './MathStage'
import type { KidMath } from '@/hooks/useKidMath'
import { EnergyStage } from './EnergyStage'
import { LightsStage } from './LightsStage'
import type { HomeLights } from '@/hooks/useHomeLights'
import { lightsSummary } from '@/lib/wall/lights/homeAssistant'
import { SchoolStage } from './SchoolStage'
import { JobsStage } from '../jobs/JobsStage'
import { JobComicStage } from '../jobs/JobComicStage'
import { JOB_COMICS } from '@/lib/wall/jobs/jobComics'
import { RelishStage } from './RelishStage'
import { HouseChip } from '../town/HouseChip'
import { HouseStage } from '../town/HouseStage'
import { onKitchenWall, townNotes, type TownTask } from '@/lib/town/townNotes'
import { digestLine } from '@/lib/wall/school/schoolTodo'
import { RELISH_APP } from '@/lib/wall/activity/wallApps'
import { dayLabel, toDoLabel, type SchoolDigest } from '@/lib/schoolDigest/schoolDigests'
import { WebAppStage } from './WebAppStage'
import { AgendaStage, AgendaViews } from './AgendaStage'
import { StickySheet } from './KioskStickies'
import { datesLabel, weekendDates, type AgendaDay, type AgendaRow, type AgendaView } from '@/lib/wall/wallAgenda'
import { formatWatts, hasReading, type EnergyLive, type EnergyPeriod } from '@/lib/wall/energy/homeEnergy'
import { planWeek } from '@/lib/wall/wallDates'

/** The household tools in the bottom bar. Call is the canvas's own (it opens
 *  the Calling activity); the rest are the Shell's sheets. */
export interface KioskTools {
  onTravelDay?: () => void
  onGroceries: () => void
  onRecipes: () => void
  /** Secondary actions, behind one labelled More button. */
  more: { id: string; label: string; sub?: string; icon: LucideIcon; onSelect: () => void }[]
}

export interface KioskCanvasProps {
  previewPlan?: import('@/lib/wall/activity/kitchenDay').KitchenDay
  kitchenDisplay?: boolean
  calendarDown?: boolean
  displayScope?: string
  isDark: boolean
  activity: KioskActivity
  now: Date
  moment: WallMoment
  dateLabel: string
  clock: string
  weather: { icon: LucideIcon; temp: number; condition: string } | null
  freshness?: ReactNode
  tools: KioskTools
  members: FamilyMember[]
  /** Today's rows, already privacy-filtered (wallTodayRows). */
  rows: WallTodayRow[]
  /** The same rows minus what After school already lists. */
  homeRows: WallTodayRow[]
  kidsNow: MomentKid[]
  focusRows: WallTodayRow[]
  handoffs: MomentHandoff[]
  checklists: { member: FamilyMember; list: WallChecklist | null; live?: string | null }[]
  bedtime: BedtimeGrid
  dinner: KioskDinner | null
  dinnerMenu?: DinnerMenu
  nextMeal: { label: string; title: string; imageUrl: string | null; onOpen?: () => void } | null
  comingUp: ComingUpRow[]
  question: { text: string; isHandoff: boolean } | null
  groceryListTitle: string | null
  /** The grocery list's open items, shown beside a proposal ("where they'll go"). */
  groceryListItems?: string[] | null
  /** Fixed phone-book contacts for design previews (never dials). */
  phoneFixture?: PhoneFixture
  /** Idempotent save of grocery lines (saveGroceryLines over the family list). */
  saveGroceries: (lines: GroceryLine[]) => Promise<GroceryLineResult[]>
  /** A person's day page (KidDayView) when the stage is a person. */
  personPage: ReactNode
  /** The recipe viewer when the stage is a recipe, and its title. */
  recipePage: ReactNode
  recipeTitle: string | null
  onOpenRecipe: () => void
  onTapRow: (id: string) => void
  /** Opens a piece of school work (a homework or paper task) by its id. */
  onOpenWork?: (taskId: string) => void
  /** Ticks a task or routine on the day's lists off. */
  onCompleteRow?: (id: string, title?: string) => void
  onUndoRow?: (id: string, title?: string) => void
  /** Moves a task to another day (the move sheet's presets). */
  onPushTask?: (id: string, preset: PushPreset) => void
  /** All of today · This weekend (the dock's Today), and its checks both ways. */
  agenda?: Record<AgendaView, AgendaDay[]> & { sometime?: AgendaRow[]; week?: AgendaDay[] }
  onSetDone?: (row: AgendaRow, done: boolean) => void
  /** Saves a sticky for Home: its words and who it's from (a member id). */
  onAddSticky?: (text: string, by: string | null) => Promise<boolean>
  onTick: (member: FamilyMember, row: KidRow) => void
  onClaim: () => void
  onTapQuestion: () => void
  /** A short confirmation on the wall's flash line. */
  flash: (msg: string) => void
  /** Sentences said to the wall: what it can save and what it knows. */
  voice?: WallVoice
  /** Wall v1: the Home screens chosen from the household's
   *  routines, the trimmed bar and automatic dark. Without it, the slice-7 Home. */
  v1?: KioskV1Data
  /** Design previews only: hold the listener in one state. */
  listenerPreview?: ListenerPreview
  /** The family's next seven days and what the wall knows of a task, for the
   *  conversation's pictures (Kitchen wall v2, stage 3). */
  week?: WallTalkWeek
  /** Math of the day: each kid's problem, streak and the writes (useKidMath). */
  math?: KidMath
  /** The house's power from the wall Pi's home-energy bridge (useHomeEnergy);
   *  null where there's no bridge, which hides the Energy tile. */
  energy?: EnergyLive | null
  /** A period's totals for the Energy stage's Today / 7 days / 30 days. */
  loadEnergyPeriod?: (days: number) => Promise<EnergyPeriod>
  /** The house's lights through Home Assistant on the wall Pi (useHomeLights);
   *  absent elsewhere, which hides the Lights button. */
  lights?: HomeLights | null
  /** The kept 5pm school digests, newest day first (useSchoolDigests);
   *  absent hides the School digest tile. */
  schoolDigests?: SchoolDigest[]
  /** The family's open things that hang in the town (useHouseNotes); absent
   *  hides the house. */
  house?: TownTask[] | null
  /** The wall's seven days, for what's coming up. */
  days?: WallDayData[]
  /** One child's part of a school task. */
  onKidDone?: (taskId: string, kidId: string, done: boolean) => void
  /** Re-read them (the wall never "comes back" to a tab, so it asks on open). */
  onRefreshDigests?: () => void
}

const JOBS_FONT = 'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&display=swap'
const V2_FONTS = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,300..600&family=Instrument+Sans:wght@400;500;600;700&display=swap'
/** Kitchen wall v2's faces, loaded once when the v1 wall mounts. */
function useWallFonts(on: boolean) {
  useEffect(() => {
    if (!on || import.meta.env.MODE === 'test' || typeof document === 'undefined' || document.getElementById('kw-fonts')) return
    const link = document.createElement('link')
    link.id = 'kw-fonts'
    link.rel = 'stylesheet'
    link.href = V2_FONTS
    document.head.appendChild(link)
    // The jobs' rounded face: for the kids' jobs only.
    const fun = document.createElement('link')
    fun.id = 'kw-fonts-jobs'
    fun.rel = 'stylesheet'
    fun.href = JOBS_FONT
    document.head.appendChild(fun)
  }, [on])
}

/** What the Shell hands the v1 Home; the canvas adds the handlers. */
export type KioskV1Data = Pick<KioskHomeV1Props, 'pick' | 'anchors' | 'kids' | 'restLine' | 'restSub' | 'notes' | 'talks' | 'question' | 'tomorrow' | 'weekend' | 'onAnotherQuestion' | 'board' | 'jobs' | 'schoolLoose'> & {
  onNotes: () => void
  /** The day's scenes, for picking one by hand. `clock`
   *  is the scene the clock would show; `held` when a pick is leading. */
  scenes?: { choices: KioskScreen[]; clock: KioskScreen; held: boolean; onPick: (screen: KioskScreen) => void }
  /** Local preview of another time of day (localhost ?at=6:58). */
  at?: Date
  /** The bar's NEXT: the day's next landmark (from the routines) or event. */
  next: { time: string; title: string } | null
}

export function KioskCanvas(p: KioskCanvasProps) {
  const { state, dispatch, nowMs, touched } = p.activity
  const stage = currentStage(state)
  const comp = useMemo(() => kioskComposition(p.moment, p.now), [p.moment, p.now])
  const kitchen = useKitchenDay(p.displayScope, localYmd(p.now))
  const plan = p.displayScope === 'sample-kitchen' ? p.previewPlan : kitchen
  const paired = !!(p.v1 && (p.kitchenDisplay || plan))
  const plannedMeal = plan?.items.find(isMeal)?.name.replace(/^(?:eat |have )?(?:family )?(?:dinner|supper)\s*[·:–—-]?\s*/i, '')
  const hold = useMemo(() => ({ bedtimeInProgress: p.bedtime.inProgress, readingDinner: paired }), [p.bedtime.inProgress, paired])
  const { setHold } = p.activity
  const goBack = useCallback(() => dispatch({ type: 'BACK' }), [dispatch])
  const goHome = useCallback(() => dispatch({ type: 'HOME' }), [dispatch])
  useEffect(() => { setHold(hold) }, [hold, setHold])
  const memberById = useCallback((id: string) => p.members.find((m) => m.id === id) ?? null, [p.members])

  // Cooking's recipe loads whenever a session exists (on stage or held), so
  // the held column can show the step and a reload restores it.
  const cookingSource = state.cooking?.source ?? null
  const { recipe, loading, error } = useCookingRecipe(cookingSource)
  const steps = useMemo(() => cookingSteps(recipe?.instructions), [recipe])
  useEffect(() => {
    if (state.cooking && recipe && state.cooking.stepCount !== steps.length) {
      dispatch({ type: 'STEPS_LOADED', key: state.cooking.key, stepCount: steps.length })
    }
  }, [state.cooking, recipe, steps.length, dispatch])

  const departure = useMemo(
    () => buildDeparture(p.kidsNow, p.rows, new Date(nowMs), state.departure.checked),
    [p.kidsNow, p.rows, nowMs, state.departure.checked],
  )

  const place = kioskPlaceWithHold(state, {
    daypartLabel: comp.label,
    dinnerTitle: p.dinner?.title ?? null,
    recipeTitle: p.recipeTitle,
    departureLabel: departure.label,
    memberName: (id) => memberById(id)?.name ?? null,
    weekendDates: datesLabel(weekendDates(p.now)),
  })
  const chips = heldChips(state, nowMs, hold)
  const houseNotes = useMemo(() => (p.house ? townNotes(p.house, p.v1?.at ?? p.now).filter(onKitchenWall) : null), [p.house, p.v1?.at, p.now])
  // The Overview: today's family calendar (tomorrow's at night), and the
  // to-dos (timed ones first), which the House's sign counts and the House lists.
  const overview = useMemo(() => {
    const now = p.v1?.at ?? p.now, tasks = p.house ?? []
    const cal = (rows: WallTodayRow[], day: 'today' | 'tomorrow') => overviewCalendar({ rows, days: p.days ?? [], kids: p.v1?.kids ?? [], tasks, members: p.members, now, day })
    const today = p.v1 ? overviewToday({ rows: p.v1.weekend.rows, anytime: p.v1.weekend.anytime.map((a) => ({ ...a, ids: a.ids ?? [] })), tasks, now }) : []
    const school = p.v1 ? schoolOwns(schoolTodo({ kids: p.v1.kids, notes: houseNotes ?? [], ahead: p.v1.board?.school ?? [], loose: p.v1.schoolLoose, now })) : () => false
    return {
      calendar: cal(p.v1?.weekend.rows ?? [], 'today'),
      tomorrowCalendar: cal(p.v1?.weekend.tomorrow ?? [], 'tomorrow'),
      // At night the strip already shows tomorrow, so what's ahead starts a day later.
      coming: overviewComing({ days: p.days ?? [], tasks, members: p.members, now, from: p.v1 && wallHome(p.v1.pick, now) === 'night' ? 2 : 1 }),
      todo: houseTodo(today.filter((r) => !school(r))),
      done: (p.days ?? []).filter((d) => d.isToday).flatMap((d) => Object.values(d.items).flat()).filter((it) => it.type === 'task' && it.completed).map((it) => it.title),
    }
  }, [p.v1, p.now, p.house, p.days, p.members, houseNotes])
  const next = nextCommitment(p.rows, p.now)
  const [moreOpen, setMoreOpen] = useState(false)
  const showHeld = showsHeldColumn(state) && !(paired && (moreOpen || stage.kind === 'dinner'))
  // Home is the town, unless a pot on the stove has the side column.
  const townOn = p.house !== undefined && !showHeld
  const [stickyOpen, setStickyOpen] = useState(false)
  // The day the day page has stepped to, for the title ("Wednesday, Dec 16"
  // rather than "All of today"). Tied to the stage it was set on, so a new
  // visit or the other view starts back on "All of today".
  const [agendaDay, setAgendaDay] = useState<{ stage: KioskStage; label: string | null } | null>(null)
  const openedOn = stage.kind === 'agenda' && stage.view === 'today' && stage.offset ? p.agenda?.week?.[stage.offset]?.label ?? null : null
  const agendaDayTitle = agendaDay && agendaDay.stage === stage ? agendaDay.label : openedOn
  // Home's "Tomorrow ›" (the kitchen screen had no way to
  // other days): opens the day page one day on, where ‹ › keep stepping.
  const openTomorrow = p.agenda && p.onSetDone && (p.agenda.week?.length ?? 0) > 1
    ? () => { setMoreOpen(false); dispatch({ type: 'OPEN', stage: { kind: 'agenda', view: 'today', offset: 1 } }) }
    : null

  // ─── Commands: buttons, typing and speech all land here ───
  const startCooking = useCallback((): string => {
    const d = p.dinner
    if (!d?.source || !d.key) return 'No recipe steps saved for tonight'
    dispatch({ type: 'START_COOKING', key: d.key, title: d.title, source: d.source, baseServes: d.baseServes, now: Date.now() })
    return `Cooking ${d.title}`
  }, [p.dinner, dispatch])

  const addMissing = useCallback((): string => {
    const d = p.dinner
    if (!d || d.ingredients.length === 0) return 'No ingredient list for tonight'
    const factor = servesFactor(state.serves ?? d.baseServes, d.baseServes)
    const texts = d.ingredients.filter((_, i) => !state.have.includes(i)).map((l) => scaledLine(l, factor).text)
    if (!texts.length) return 'Nothing missing'
    dispatch({ type: 'GROCERY_PROPOSE', proposal: proposeGroceries(texts, 'dinner') })
    return `${texts.length} to check`
  }, [p.dinner, state.serves, state.have, dispatch])

  const outOfSomething = useCallback(() => {
    if (!state.cooking || !recipe) return
    const factor = servesFactor(state.cooking.serves, state.cooking.baseServes)
    const texts = recipe.ingredients.filter(isIngredientLine).map((l) => scaledLine(l, factor).text)
    dispatch({ type: 'GROCERY_PROPOSE', proposal: proposeGroceries(texts, 'cooking', false) })
  }, [state.cooking, recipe, dispatch])

  const startTimer = useCallback((minutes: number, label: string) => {
    dispatch({ type: 'START_TIMER', id: `t${Date.now().toString(36)}${Math.round(minutes)}`, label, minutes, now: Date.now() })
  }, [dispatch])

  const runCommand = useCallback((c: KioskCommand): string => {
    switch (c.type) {
      case 'show-dinner':
        if (!p.dinner) return 'No dinner planned tonight'
        dispatch({ type: 'OPEN', stage: { kind: 'dinner' } })
        return `Dinner: ${p.dinner.title}`
      case 'set-serves':
        dispatch({ type: 'SET_SERVES', serves: c.serves })
        if (stage.kind !== 'cooking' && stage.kind !== 'dinner' && p.dinner) dispatch({ type: 'OPEN', stage: { kind: 'dinner' } })
        return `Serving ${c.serves}`
      case 'add-missing':
        return addMissing()
      case 'start-cooking':
        return startCooking()
      case 'next-step':
      case 'prev-step':
        if (!state.cooking) return 'Nothing is cooking'
        if (stage.kind !== 'cooking') dispatch({ type: 'RESUME_COOKING' })
        dispatch({ type: c.type === 'next-step' ? 'NEXT_STEP' : 'PREV_STEP' })
        return c.type === 'next-step' ? 'Next step' : 'Previous step'
      case 'start-timer': {
        const label = state.cooking ? `${c.minutes} min · step ${state.cooking.step + 1}` : `${c.minutes} min`
        startTimer(c.minutes, label)
        return `Timer · ${c.minutes} min`
      }
      case 'stop-timer': {
        const t = soonestTimer(state.timers, Date.now())
        if (!t) return 'No timer running'
        dispatch({ type: 'STOP_TIMER', id: t.id })
        return `Stopped ${t.label}`
      }
      case 'resume-cooking':
        if (!state.cooking) return 'Nothing is cooking'
        dispatch({ type: 'RESUME_COOKING' })
        return 'Back to cooking'
      case 'home':
        dispatch({ type: 'HOME' })
        return 'Overview'
      case 'back':
        dispatch({ type: 'BACK' })
        return 'Back'
    }
  }, [p.dinner, stage.kind, state.cooking, state.timers, addMissing, startCooking, startTimer, dispatch])

  // One path for every sentence: speech, typing and the dock's chip.
  const tell = useTellSymphony(runCommand, p.voice, p.listenerPreview)

  // Say which timer finished, through the wall's speaker, just after the ring.
  const announced = useRef<Set<string>>(new Set())
  const { listener, live: listenerLive } = tell
  useEffect(() => {
    for (const t of state.timers) {
      if (!isTimerDone(t, nowMs)) { announced.current.delete(t.id); continue }
      if (announced.current.has(t.id)) continue
      announced.current.add(t.id)
      if (!finishedLive(t, nowMs) || !listenerLive) continue
      const text = doneAnnouncement(t)
      setTimeout(() => { void speechFor(text).then((wav) => (wav ? listener.play(wav) : listener.say(text))) }, 1200)
    }
  }, [state.timers, nowMs, listener, listenerLive])
  const [typing, setTyping] = useState(false)
  useWallFonts(!!p.v1)

  const save = useCallback(async (lines: GroceryLine[]) => {
    if (!lines.length) return
    dispatch({ type: 'GROCERY_SAVING', keys: lines.map((l) => l.key) })
    let results: GroceryLineResult[]
    try { results = await p.saveGroceries(lines) } catch { results = lines.map((l) => ({ key: l.key, ok: false })) }
    dispatch({ type: 'GROCERY_RESULTS', results })
    const ok = results.filter((r) => r.ok).length
    const failed = results.length - ok
    p.flash(failed ? `${ok} added · ${failed} didn’t save` : `Added ${ok} to ${p.groceryListTitle ?? 'Groceries'}`)
  }, [p, dispatch])

  // Move focus to the place when the activity changes, so a screen reader
  // (and a keyboard in dev) follows the stage.
  const placeRef = useRef<HTMLHeadingElement>(null)
  const mounted = useRef(false)
  useEffect(() => {
    if (mounted.current) placeRef.current?.focus()
    mounted.current = true
  }, [stage.kind])

  const placeId = usePlaceOrDefault()
  const scenery = useSceneryPreferences()
  const art = sceneryArt(scenery.sceneryStyle, placeId, p.isDark && scenery.lightingChoice === 'auto' ? 'nighttime' : scenery.sceneryLighting)

  // More, in place (Kitchen wall v2): the Shell's tools by id, with the
  // canvas's own Recipes, Call and Listening — the places that used to sit
  // on the moments live here (and by voice). Typing is a tap on the mic.
  // Toggles keep it open so their new label shows; everything else closes it.
  const l = tell.listener
  // Read it to me: the comic's steps in the wall's voice, where it can speak.
  const readAloud = tell.live ? (text: string) => { void speechFor(text).then((wav) => (wav ? l.play(wav) : l.say(text))) } : undefined
  const shellTile = (id: string): MoreTile | null => {
    const t = p.tools.more.find((m) => m.id === id)
    return t ? { ...t, onSelect: () => { if (id !== 'theme') setMoreOpen(false); t.onSelect() } } : null
  }
  const listenTile: MoreTile = tell.live
    ? {
        id: 'listen', label: l.muted ? 'Listening is off' : 'Listening is on',
        sub: l.muted ? `Tap to listen for “${l.wake ?? 'Hey Symphony'}” again` : l.quiet ? 'Quiet hours now · tap to mute' : 'Tap to mute',
        icon: l.muted ? MicOff : Mic, onSelect: () => l.mute(!l.muted),
      }
    : {
        id: 'listen', label: tell.voiceOn && tell.supported ? 'Voice is on' : 'Voice is off',
        sub: tell.supported ? (tell.voiceOn ? 'Listens when you tap the mic · tap to turn off' : 'Tap to let this screen listen when you tap the mic') : 'This screen can’t listen · type instead',
        icon: tell.voiceOn && tell.supported ? Mic : MicOff,
        onSelect: tell.supported ? tell.toggleVoice : () => { setMoreOpen(false); setTyping(true) },
      }
  const talk = tell.talk
  const endTalk = () => { talk.end(); tell.clearReply() }
  const math = p.math
  const openMath = useCallback((memberId?: string) => {
    if (memberId) math?.select(memberId)
    dispatch({ type: 'OPEN', stage: { kind: 'math' } })
  }, [math, dispatch])
  const mathLeft = math ? math.kids.filter((k) => k.daily?.status === 'open').length : 0
  // Only the wall Pi runs the home-energy bridge; elsewhere the tile stays hidden.
  const energy = p.energy ?? null
  const energyNow = energy && hasReading(energy.now) ? energy.now : null
  const hasLights = !!p.lights && p.lights.status !== 'absent'
  const moreTiles = [
    paired && p.bedtime.inProgress ? { id: 'bedtime', label: 'Bedtime', icon: Star, onSelect: () => { setMoreOpen(false); dispatch({ type: 'OPEN', stage: { kind: 'bedtime' } }) } } : null,
    paired && !state.departure.done && state.departure.checked.length ? { id: 'leaving', label: 'Leaving', icon: ChevronRight, onSelect: () => { setMoreOpen(false); dispatch({ type: 'OPEN', stage: { kind: 'departure' } }) } } : null,
    paired && p.v1?.jobs?.kids.length ? { id: 'jobs', label: 'Jobs', icon: Star, onSelect: () => { setMoreOpen(false); dispatch({ type: 'OPEN', stage: { kind: 'jobs' } }) } } : null,
    talk.enabled ? { id: 'plan', label: 'Help me plan the week', sub: planWeek(p.now, talk.weekStartsOn).label, icon: CalendarDays, onSelect: () => { setMoreOpen(false); void tell.handle('Help me plan the week', false) } } : null,
    math && math.kids.length > 0
      ? { id: 'math', label: 'Math of the day', sub: mathLeft ? `${mathLeft} still to solve` : 'All done today', icon: Calculator, onSelect: () => { setMoreOpen(false); openMath() } }
      : null,
    energyNow
      ? { id: 'energy', label: 'Energy', sub: `Solar ${formatWatts(energyNow.pv)} · using ${formatWatts(energyNow.house)}`, icon: Zap, onSelect: () => { setMoreOpen(false); dispatch({ type: 'OPEN', stage: { kind: 'energy' } }) } }
      : null,
    hasLights
      ? { id: 'lights', label: 'Lights', sub: p.lights!.status === 'ready' ? lightsSummary(p.lights!.lights) : 'Connect the wall', icon: Lightbulb, onSelect: () => { setMoreOpen(false); dispatch({ type: 'OPEN', stage: { kind: 'lights' } }) } }
      : null,
    p.schoolDigests
      ? {
          id: 'digest', label: 'School digest',
          sub: p.schoolDigests[0] ? `${dayLabel(p.schoolDigests[0], localYmd(p.now))} · ${toDoLabel(p.schoolDigests[0].toDoCount)}` : 'The 5pm email, kept',
          icon: GraduationCap,
          onSelect: () => { setMoreOpen(false); p.onRefreshDigests?.(); dispatch({ type: 'OPEN', stage: { kind: 'digest' } }) },
        }
      : null,
    { id: 'relish', label: 'Relish', sub: 'Dinner games and questions', icon: MessageCircleHeart, onSelect: () => { setMoreOpen(false); dispatch({ type: 'OPEN', stage: { kind: 'relish' } }) } },
    p.onAddSticky ? { id: 'sticky', label: 'Add a sticky', sub: 'A note for the house', icon: Plus, onSelect: () => { setMoreOpen(false); setStickyOpen(true) } } : null,
    shellTile('list'),
    { id: 'recipes', label: 'Recipes', sub: 'The family’s recipes', icon: BookOpen, onSelect: () => { setMoreOpen(false); p.tools.onRecipes() } },
    shellTile('notes'),
    { id: 'call', label: 'Call', sub: 'Faces, big enough for the kids', icon: Phone, onSelect: () => { setMoreOpen(false); dispatch({ type: 'OPEN', stage: { kind: 'calling' } }) } },
    shellTile('theme'),
    listenTile,
    shellTile('guest'),
    shellTile('settings'),
  ].filter((t): t is MoreTile => !!t)
  const morePanel = <KioskMorePanel tiles={moreTiles} onDone={() => setMoreOpen(false)} />

  // ─── Talking with Symphony (stage 3) ───
  // A card, the week being planned or a day Symphony pointed at takes the
  // canvas (lead · conversation); otherwise the conversation takes the side
  // column of a two-column moment, and the reply band serves the rest.
  const week = p.week
  const talkOn = !!p.v1 && talk.enabled && talk.active && !!week
  const takeover = talkOn && (talk.planning || !!talk.card || talk.pointed.some((d) => week!.days.some((w) => localYmd(w.date) === d)))
  const bandMoment = stage.kind !== 'home' || !p.v1 || talkUsesBand(p.v1.pick.screen)
  const talkInSide = talkOn && !moreOpen && (takeover || !bandMoment)
  const convo = talkOn && week ? (
    <WallConversation talk={talk} info={week.task} today={p.now}
      onApprove={() => void tell.approveCard()} onUndo={() => void tell.undoCard()} onBack={takeover ? undefined : endTalk} />
  ) : null

  const openSchool = () => { setMoreOpen(false); p.onRefreshDigests?.(); dispatch({ type: 'OPEN', stage: { kind: 'digest' } }) }
  let content: ReactNode
  const homeAlerts: KioskHomeV1Props['homeAlerts'] = p.lights?.status === 'ready' ? { warnings: p.lights.warnings, turnOff: (id) => { void p.lights!.callService('switch', 'turn_off', { entity_id: id }) } } : undefined
  switch (stage.kind) {
    case 'home':
      content = p.v1 ? (
        <KioskWallHome
          {...p.v1} now={p.v1.at ?? p.now} members={p.members} dinner={p.dinner} bedtime={p.bedtime}
          have={state.have} scale={p.dinner ? Math.max(1, Math.round((state.serves ?? p.dinner.baseServes) / p.dinner.baseServes)) : 1}
          onTick={p.onTick} onTapRow={p.onTapRow} onOpenWork={p.onOpenWork} onCompleteRow={p.onCompleteRow} onUndoRow={p.onUndoRow} onPushTask={p.onPushTask} onKidDone={p.onKidDone}
          town={townOn ? {
            plan,
            displayScope: p.displayScope,
            notes: houseNotes ?? [], digest: digestLine(p.schoolDigests, p.v1.at ?? p.now), ...overview,
            // The school opens its own page: the digest, each child's homework.
            onOpen: (building) => { if (building === 'school' && p.schoolDigests) openSchool(); else dispatch({ type: 'OPEN', stage: { kind: 'house', building } }) },
          } : undefined}
          homeAlerts={homeAlerts}
          onOpenKid={(m) => dispatch({ type: 'OPEN', stage: { kind: 'person', memberId: m.id } })}
          onToggleHave={(index) => dispatch({ type: 'TOGGLE_HAVE', index })}
          onScale={(n) => { if (p.dinner) dispatch({ type: 'SET_SERVES', serves: p.dinner.baseServes * n }) }}
          onAddMissing={() => { const said = addMissing(); if (said === 'Nothing missing' || said.startsWith('No')) p.flash(said) }}
          onOpenRecipe={p.onOpenRecipe}
          onStartCooking={() => { const said = startCooking(); if (said.startsWith('No')) p.flash(said) }}
          aside={moreOpen ? morePanel : undefined}
          talk={talkInSide && !bandMoment ? convo : undefined}
          math={math}
          onOpenMath={(m) => openMath(m.id)}
          onOpenDay={p.agenda && p.onSetDone ? () => { setMoreOpen(false); dispatch({ type: 'OPEN', stage: { kind: 'agenda', view: p.now.getDay() === 0 || p.now.getDay() === 6 ? 'weekend' : 'today' } }) } : undefined}
          onOpenSchool={p.schoolDigests ? openSchool : undefined}
          onOpenDinner={() => { setMoreOpen(false); dispatch({ type: 'OPEN', stage: { kind: 'dinner' } }) }}
          onTravelDay={p.tools.onTravelDay}
          onOpenJobs={() => { setMoreOpen(false); dispatch({ type: 'OPEN', stage: { kind: 'jobs' } }) }}
          onOpenComic={(comic) => { setMoreOpen(false); dispatch({ type: 'OPEN', stage: { kind: 'howto', comic } }) }}
        />
      ) : (
        <KioskHome
          comp={comp} now={p.now} members={p.members} rows={p.homeRows} kidsNow={p.kidsNow} focusRows={p.focusRows}
          handoffs={p.handoffs} checklists={p.checklists} dinner={p.dinner} nextMeal={p.nextMeal} comingUp={p.comingUp}
          question={p.question} bedtime={p.bedtime} departure={departure} next={next}
          onTapRow={p.onTapRow} onTick={p.onTick} onClaim={p.onClaim} onTapQuestion={p.onTapQuestion}
          onToggleDeparture={(key) => dispatch({ type: 'DEPARTURE_TOGGLE', key })}
          onOpenKid={(m) => dispatch({ type: 'OPEN', stage: { kind: 'person', memberId: m.id } })}
          onOpenDinner={() => dispatch({ type: 'OPEN', stage: { kind: 'dinner' } })}
          onStartCooking={() => { const said = startCooking(); if (said.startsWith('No')) p.flash(said) }}
          onStartDeparture={() => dispatch({ type: 'OPEN', stage: { kind: 'departure' } })}
          onStartBedtime={() => dispatch({ type: 'OPEN', stage: { kind: 'bedtime' } })}
        />
      )
      break
    case 'dinner':
      if (paired) {
        content = <KitchenRecipe today={p.v1?.at ?? p.now} menu={p.dinnerMenu} dinner={p.dinner}
          title={p.dinner?.title || plannedMeal || 'Dinner'} state={state} dispatch={dispatch}
          start={startCooking} browse={p.tools.onRecipes} addMissing={addMissing} />
        break
      }
      content = p.dinner
        ? <DinnerStage d={p.dinner} state={state} nowMs={nowMs} dispatch={dispatch}
            onStartCooking={() => { const said = startCooking(); if (said.startsWith('No')) p.flash(said) }}
            onAddMissing={() => { const said = addMissing(); if (said === 'Nothing missing') p.flash(said) }}
            onOpenRecipe={p.onOpenRecipe} />
        : <div className="kc-card kc-fill"><p className="kc-quiet-line">No dinner planned tonight.</p></div>
      break
    case 'groceries': {
      const g = state.groceries
      const ctx = g?.origin === 'cooking' && state.cooking
        ? { title: state.cooking.title, imageUrl: p.dinner?.key === state.cooking.key ? p.dinner.imageUrl : null, sub: `For ${state.cooking.serves} · step ${state.cooking.step + 1}` }
        : p.dinner ? { title: p.dinner.title, imageUrl: p.dinner.imageUrl, sub: [`For ${state.serves ?? p.dinner.baseServes}`, p.dinner.minutes ? `${p.dinner.minutes} min` : null].filter(Boolean).join(' · ') } : null
      content = g
        ? <GroceriesStage proposal={g} listTitle={p.groceryListTitle} listItems={p.groceryListItems ?? null} context={ctx} compact={showHeld} dispatch={dispatch}
            onSave={() => { void save(linesToAdd(g)) }}
            onRetry={() => { void save(linesToRetry(g)) }} />
        : <div className="kc-card kc-fill"><p className="kc-quiet-line">Nothing to add.</p></div>
      break
    }
    case 'cooking':
      content = state.cooking
        ? <CookingStage session={state.cooking} recipe={recipe} loading={loading} error={error} timers={state.timers} nowMs={nowMs}
            dispatch={dispatch} onStartTimer={startTimer} onOutOfSomething={outOfSomething}
            onOpenRecipe={paired ? () => dispatch({ type: 'OPEN', stage: { kind: 'dinner' } }) : p.onOpenRecipe} />
        : <div className="kc-card kc-fill"><p className="kc-quiet-line">Nothing is cooking.</p></div>
      break
    case 'departure':
      content = <DepartureStage model={departure} nowMs={nowMs} dispatch={dispatch} onOpenPerson={(id) => dispatch({ type: 'OPEN', stage: { kind: 'person', memberId: id } })} />
      break
    case 'bedtime':
      content = <BedtimeStage grid={p.bedtime} onTick={(id, row) => { const m = memberById(id); if (m) p.onTick(m, row) }} />
      break
    case 'calling':
      content = <WallV2PhoneScreen embedded fixture={p.phoneFixture} onClose={() => dispatch({ type: 'BACK' })} />
      break
    case 'person':
      content = p.personPage
      break
    case 'recipe':
      content = p.recipePage
      break
    case 'math':
      content = math
        ? <MathStage math={math} now={p.now} flash={p.flash} />
        : <div className="kc-card kc-fill"><p className="kc-quiet-line">Math of the day isn’t ready.</p></div>
      break
    case 'webapp':
      content = <WebAppStage url={stage.url} title={stage.title} origin={stage.origin} routineId={stage.routineId} allow={stage.allow} onClose={goBack} />
      break
    case 'energy':
      content = <EnergyStage live={energy} now={p.now} loadPeriod={p.loadEnergyPeriod} />
      break
    case 'lights':
      content = p.lights ? <LightsStage home={p.lights} /> : null
      break
    // The kids' jobs: pictures to look at, and comics.
    case 'jobs':
      content = p.v1?.jobs
        ? <JobsStage jobs={p.v1.jobs}
            onOpenComic={(comic) => dispatch({ type: 'OPEN', stage: { kind: 'howto', comic } })}
            onOpenKid={(memberId) => dispatch({ type: 'OPEN', stage: { kind: 'person', memberId } })} />
        : <div className="kc-card kc-fill"><p className="kc-quiet-line">Nothing to show.</p></div>
      break
    case 'house':
      content = houseNotes && p.onCompleteRow && p.onUndoRow
        ? <HouseStage key={stage.building ?? 'home'} start={stage.building} notes={houseNotes} members={p.members} onDone={(id, title) => p.onCompleteRow!(`task-${id}`, title)} onUndo={(id, title) => p.onUndoRow!(`task-${id}`, title)} onMove={p.onOpenWork}
            todo={p.v1 ? {
              rows: overview.todo, night: wallHome(p.v1.pick, p.v1.at ?? p.now) === 'night',
              onDone: p.onCompleteRow, onUndo: p.onUndoRow, onPush: p.onPushTask ? (id) => p.onPushTask!(id, 'tomorrow') : undefined,
            } : undefined} />
        : <div className="kc-card kc-fill"><p className="kc-quiet-line">Nothing to show.</p></div>
      break
    case 'howto':
      content = <JobComicStage comic={JOB_COMICS[stage.comic]} readAloud={readAloud} />
      break
    case 'digest':
      content = <SchoolStage digests={p.schoolDigests ?? []} kids={p.v1?.kids ?? []} now={p.v1?.at ?? p.now} />
      break
    case 'relish':
      content = <RelishStage now={p.now} onClose={goHome} onOpenRelish={() => dispatch({ type: 'OPEN', stage: { kind: 'webapp', ...RELISH_APP } })} />
      break
    case 'agenda':
      content = p.agenda && p.onSetDone
        ? <AgendaStage key={`${stage.view}-${stage.offset ?? 0}`} initialOffset={stage.offset}
            onStepPastWeekend={(offset) => dispatch({ type: 'OPEN', stage: { kind: 'agenda', view: 'today', offset } })}
            view={stage.view} days={p.agenda} sometime={p.agenda.sometime} week={p.agenda.week} onDay={(label) => setAgendaDay({ stage, label })} members={p.members} onSetDone={p.onSetDone} onTapRow={p.onTapRow} />
        : <div className="kc-card kc-fill"><p className="kc-quiet-line">Nothing to show.</p></div>
      break
  }

  if (takeover && week) {
    content = <WallTalkStage plan={talk.planning} side={convo} lead={<WallTalkLead talk={talk} week={week} today={p.now} onBack={endTalk} />} />
  }

  if (paired && moreOpen) content = morePanel
  const W = p.weather
  const bottomTool = (label: string, sub: string | null, Icon: LucideIcon, onClick: () => void, aria?: string, active = false) => (
    <button type="button" className={`kc-tool ${active ? 'is-active' : ''}`} onClick={onClick} aria-label={aria ?? label} aria-current={active ? 'page' : undefined}>
      <Icon aria-hidden="true" /><span>{label}</span>{sub && <small>{sub}</small>}
    </button>
  )
  const v1 = p.v1
  // v1: light by day, warm dark after dinner, on its own; the old manual
  // "Dark view" forced dark all day ("patchwork").
  const dark = v1 ? v1.pick.dark : p.isDark
  // The calm wall: Home names no moment; the clock and the day say it.
  const title = paired && (moreOpen || stage.kind === 'dinner') ? (moreOpen ? 'Kitchen' : 'Dinner') : v1 && stage.kind === 'home' ? '' : stage.kind === 'agenda' && agendaDayTitle ? agendaDayTitle : place
  // Behind Home, the woodblock mountain overlook ("the
  // most recent woodblock style background"), whatever the app's own
  // scenery is set to; faint while More is open.
  const wash = v1 && stage.kind === 'home' ? sceneryArt('woodblock', 'mountain-town', 'daytime').src : null
  const wallRef = useRef<HTMLDivElement>(null)
  useDragScroll(wallRef)
  // Settings live behind a long press on the clock, away from small fingers.
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pressClock = {
    onPointerDown: () => { pressTimer.current = setTimeout(() => setMoreOpen(true), 700) },
    onPointerUp: () => { if (pressTimer.current) clearTimeout(pressTimer.current) },
    onPointerLeave: () => { if (pressTimer.current) clearTimeout(pressTimer.current) },
  }
  const heldEls = chips.map((c) => {
    const body = <>{c.timer && <Timer aria-hidden="true" />}<span>{c.label}</span>{c.timer && <b>{c.timer}</b>}</>
    if (c.kind === 'timer') return <span key={c.kind} className={`kc-held-chip ${c.ringing ? 'is-ringing' : ''}`} role="status">{body}</span>
    const kind = c.kind
    const go = () => {
      if (paired) setMoreOpen(false)
      if (kind === 'cooking') dispatch({ type: 'RESUME_COOKING' })
      else dispatch({ type: 'OPEN', stage: { kind } })
    }
    return <button key={c.kind} type="button" className={`kc-held-chip ${c.ringing ? 'is-ringing' : ''}`} onClick={go} aria-label={`${c.label}${c.timer ? ` · ${c.timer}` : ''}`}>{body}<ChevronRight aria-hidden="true" /></button>
  })

  // ─── Kitchen wall v2: top band · stage · the conversation dock ───
  if (v1) {
    // The calm wall's places ("allows you to navigate to
    // where you need to navigate"): one tap each, from any screen.
    const go = (kind: 'dinner' | 'digest' | 'relish' | 'jobs') => () => {
      setMoreOpen(false)
      if (kind === 'digest') p.onRefreshDigests?.()
      dispatch({ type: 'OPEN', stage: { kind } })
    }
    const lists = shellTile('list')
    const notes = shellTile('notes')
    const places: DockPlace[] = [
      ...(p.agenda && p.onSetDone ? [{
        id: 'today', label: 'Today', icon: CalendarDays, current: stage.kind === 'agenda' && !moreOpen,
        onSelect: () => { setMoreOpen(false); dispatch({ type: 'OPEN', stage: { kind: 'agenda', view: p.now.getDay() === 0 || p.now.getDay() === 6 ? 'weekend' : 'today' } }) },
      }] : []),
      { id: 'dinner', label: 'Dinner', icon: Utensils, onSelect: go('dinner'), current: stage.kind === 'dinner' && !moreOpen },
      ...(v1.jobs?.kids.length ? [{ id: 'jobs', label: 'Jobs', icon: Star, onSelect: go('jobs'), current: (stage.kind === 'jobs' || stage.kind === 'howto') && !moreOpen }] : []),
      { id: 'relish', label: 'Relish', icon: MessageCircleHeart, onSelect: go('relish'), current: stage.kind === 'relish' && !moreOpen },
      ...(lists ? [{ id: 'lists', label: 'Lists', icon: ShoppingCart, onSelect: lists.onSelect }] : []),
      // The lights: only where Home Assistant answers, the wall Pi.
      ...(hasLights ? [{ id: 'lights', label: 'Lights', icon: Lightbulb, onSelect: () => { setMoreOpen(false); dispatch({ type: 'OPEN', stage: { kind: 'lights' } }) }, current: stage.kind === 'lights' && !moreOpen }] : []),
      ...(p.schoolDigests ? [{ id: 'school', label: 'School', icon: GraduationCap, onSelect: go('digest'), current: stage.kind === 'digest' && !moreOpen }] : []),
      ...(notes ? [{ id: 'notes', label: 'Notes', icon: StickyNote, onSelect: notes.onSelect }] : []),
    ]
    const screen = stage.kind === 'home' ? v1.pick.screen : stage.kind === 'cooking' ? 'cooking' : 'activity'
    const copy = dockCopy(moreOpen ? 'more' : screen)
    // Home only away from Home: an activity, an answer, More, the week.
    const away = stage.kind !== 'home' || moreOpen || takeover || talk.active || !!tell.answer
    const wallNow = v1.at ?? p.now
    const ampm = /PM$/i.test(p.clock) ? 'pm' : /AM$/i.test(p.clock) ? 'am' : ''
    // The wall as the picture Today: the sky across the
    // top holds the date, the clock, the print and the sun's path; Home's
    // paper sheet sits below it. A side panel (More, the conversation)
    // brings back the classic Home.
    const picture = !paired && stage.kind === 'home' && readTodayLook() === 'picture' && !moreOpen && !(talkInSide && !bandMoment)
    const town = picture && townOn
    const pictureNight = picture && wallHome(v1.pick, wallNow) === 'night'
    const toKitchen = () => {
      setMoreOpen(false)
      setTyping(false)
      setStickyOpen(false)
      if (tell.isListening) {
        if (tell.live) tell.listener.cancel()
        else tell.stopListening()
      }
      endTalk()
      goHome()
    }
    if (paired && !away && !typing && !tell.isThinking && !tell.isListening && !tell.isSpeaking && !tell.feedback && !talk.saved) {
      return <div ref={wallRef} className="kiosk-canvas is-v1" onPointerDownCapture={touched} data-stage="home">
        <KitchenFocus viewer={p.displayScope} key={p.displayScope} plan={plan} calendar={overview.calendar} calendarDown={p.calendarDown} now={wallNow} weather={W}
          held={chips.flatMap((chip, i) => chip.kind === 'cooking' ? [heldEls[i]] : [])}
          timerLabel={chips.find(c => c.kind === 'timer')?.timer}
          timers={state.timers.length ? <TimerList timers={state.timers} nowMs={nowMs} dispatch={dispatch} /> : null}
          alerts={homeAlerts} dinner={p.dinner?.title} onDinner={go('dinner')} onTomorrow={openTomorrow}
          onTasks={houseNotes && p.onCompleteRow && p.onUndoRow ? () => dispatch({ type: 'OPEN', stage: { kind: 'house' } }) : null} onMore={() => setMoreOpen(true)} />
        {stickyOpen && p.onAddSticky && <StickySheet members={p.members} onSave={p.onAddSticky} onClose={() => setStickyOpen(false)} />}
      </div>
    }
    const kitchenHeld = chips.flatMap((chip, i) => chip.kind === 'cooking' || chip.kind === 'timer' ? [heldEls[i]] : [])
    const dockHeld = paired ? kitchenHeld : heldEls
    const shownPlaces: DockPlace[] = paired ? [
      ...(stage.kind !== 'dinner' && (plannedMeal || p.dinner || p.dinnerMenu) ? [{
        id: 'dinner', label: stage.kind === 'cooking' ? 'Full recipe' : 'Dinner', icon: BookOpen, onSelect: go('dinner'),
      }] : []),
    ] : picture ? places.filter((x) => ['today', 'dinner', 'jobs', 'lists', 'lights'].includes(x.id)) : places
    return (
      <div ref={wallRef} className={`kiosk-canvas is-v1 ${paired ? 'is-kitchen' : ''} ${dark ? 'is-dark dark' : ''} sky-${stage.kind === 'home' ? v1.pick.screen : 'activity'} ${moreOpen ? 'is-more' : ''} ${picture ? 'is-picture-home' : ''} ${town ? 'is-town-home' : ''}`} onPointerDownCapture={touched} data-stage={paired && moreOpen ? 'more' : stage.kind}>
        {!paired && wash && !town && <div className={`kv-wash is-woodblock ${moreOpen ? 'is-faint' : ''}`} aria-hidden="true"><img src={wash} alt="" /></div>}
        {picture && !town && (
          <div className="kq-sky-path">
            <WallDayPath
              rows={wallDayRows(pictureNight ? v1.weekend.tomorrow : v1.weekend.rows, {
                now: pictureNight ? new Date(new Date(wallNow).setHours(0, 0, 0, 0)) : wallNow, members: p.members,
                dinner: pictureNight ? null : p.dinner, dinnerMin: v1.anchors.dinner,
              })}
              now={wallNow} showNow={!pictureNight} members={p.members}
              onTapRow={(id) => (id === DINNER_ROW ? dispatch({ type: 'OPEN', stage: { kind: 'dinner' } }) : p.onTapRow(id))} />
          </div>
        )}
        <header className={`kw-top ${stage.kind === 'home' ? 'is-home' : ''}`}>
          {/* Home's masthead: the day's numeral, a greeting, the
              date and the weather; the clock keeps the right edge everywhere.
              On the picture, Today's heading: the weather over the date. */}
          {picture ? (<>
            <span className="kq-mast">
              <span className="kq-eyebrow">{pictureNight ? 'Tonight' : 'Today'}{W ? ` · ${Math.round(W.temp)}° and ${W.condition.toLowerCase()}` : ''}</span>
              <b className="kq-title">{wallNow.toLocaleDateString('en-US', { weekday: 'long' })}, {wallNow.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}</b>
            </span>
            {!paired && openTomorrow && <button type="button" className="kw-next-day" onClick={openTomorrow}>Tomorrow<ChevronRight aria-hidden="true" /></button>}
          </>) : stage.kind === 'home' ? (
            <span className="kw-mast">
              <span className="kw-num" aria-hidden="true">{wallNow.getDate()}</span>
              <span className="kw-mast-words">
                <b className="kw-greet">{greeting(wallNow)}</b>
                <span className="kw-date">{p.dateLabel}{W ? ` · ${Math.round(W.temp)}° and ${W.condition.toLowerCase()}` : ''}</span>
              </span>
              {!paired && openTomorrow && <button type="button" className="kw-next-day" onClick={openTomorrow}>Tomorrow<ChevronRight aria-hidden="true" /></button>}
            </span>
          ) : <span className="kw-date">{p.dateLabel}</span>}
          {p.freshness}
          {stage.kind === 'agenda'
            ? <span className="kw-grow ka-band"><AgendaViews view={stage.view} onView={(view) => dispatch({ type: 'OPEN', stage: { kind: 'agenda', view } })} /></span>
            // Stickies ride the band on every Home moment but the quiet one,
            // which lays them out large in its lead, unless the kids' school
            // work takes that room.
            : <span className="kw-grow" />}
          {W && stage.kind !== 'home' && <span className="kw-wx" title={W.condition}><W.icon aria-hidden="true" />{Math.round(W.temp)}° · {W.condition.toLowerCase()}</span>}
          <h1 className="kw-moment" ref={placeRef} tabIndex={-1} aria-live="polite">{title}</h1>
          <span className="kw-clock" {...pressClock}>{p.clock.replace(/\s?[AP]M$/i, '')}<small>{ampm}</small></span>
        </header>

        <div className={`kc-stage ${showHeld ? 'is-held' : ''}`}>
          {showHeld && <HeldColumn session={state.cooking} recipe={recipe} timers={state.timers} nowMs={nowMs} dispatch={dispatch} />}
          <main className={`kc-main is-${stage.kind} ${stage.kind === 'home' ? `v1-${v1.pick.screen}` : ''}`}>
            {paired && (moreOpen || stage.kind === 'dinner') ? content :
              <KioskPaged outerClassName="kc-main-inner" resetKey={stage.kind}>{content}</KioskPaged>}
          </main>
          {!paired && moreOpen && (stage.kind !== 'home' || takeover) && <div className="kw-more-over">{morePanel}</div>}
        </div>

        <KioskDock
          tell={tell} copy={copy} typing={typing} setTyping={setTyping}
          kitchen={paired}
          onHome={paired ? toKitchen : away ? () => { setMoreOpen(false); setTyping(false); endTalk(); dispatch({ type: 'HOME' }) } : undefined}
          onBack={paired && (moreOpen || (stage.kind === 'cooking' && state.stack.at(-2)?.kind === 'dinner')) ? undefined : state.stack.length >= (paired ? 3 : 2) ? () => dispatch({ type: 'BACK' }) : undefined}
          moreOpen={moreOpen} onMore={() => setMoreOpen((o) => !o)}
          held={dockHeld.length && !(paired && stage.kind === 'dinner' && state.cooking && !state.timers.length) ? <div className="kw-held" aria-label="Held activities">{dockHeld}</div> : null}
          next={v1.next}
          replyInSide={talkInSide}
          places={shownPlaces}
          extra={picture && !town && houseNotes ? <HouseChip notes={houseNotes} onOpen={() => dispatch({ type: 'OPEN', stage: { kind: 'house' } })} /> : undefined}
        />
        {stickyOpen && p.onAddSticky && <StickySheet members={p.members} onSave={p.onAddSticky} onClose={() => setStickyOpen(false)} />}
      </div>
    )
  }

  return (
    <div className={`kiosk-canvas ${dark ? 'is-dark dark' : ''}`} onPointerDownCapture={touched} data-stage={stage.kind}>
      <header className="kc-top">
        <div className="kc-time">
          <img className="kc-mark" src="/symphony-logo.png" alt="Symphony" />
          <div><b className="kc-clock">{p.clock}</b><span className="kc-date">{p.dateLabel}</span></div>
          {p.freshness}
        </div>
        <div className="kc-place-wrap">
          <small aria-hidden="true">YOU ARE IN</small>
          <h1 className="kc-place" ref={placeRef} tabIndex={-1} aria-live="polite">{title}</h1>
        </div>
        <div className="kc-top-right">
          {W && <span className="kc-weather" title={W.condition}><W.icon aria-hidden="true" />{Math.round(W.temp)}° · {W.condition.toLowerCase()}</span>}
          <span className="kc-context"><Home aria-hidden="true" />Household</span>
        </div>
      </header>

      <div className={`kc-stage ${showHeld ? 'is-held' : ''}`}>
        {showHeld && <HeldColumn session={state.cooking} recipe={recipe} timers={state.timers} nowMs={nowMs} dispatch={dispatch} />}
        <main className={`kc-main is-${stage.kind} ${stage.kind === 'home' ? `part-${comp.part}` : ''}`}>
          {scenery.showScenery && stage.kind === 'home' && comp.part === 'quiet' && (
            <div className="kc-scenery" aria-hidden="true"><img src={art.src} alt="" /></div>
          )}
          <div className="kc-main-inner">{content}</div>
        </main>
      </div>

      <nav className="kc-bar" aria-label="Kiosk">
        <button type="button" className="kc-nb" onClick={() => dispatch({ type: 'HOME' })} aria-current={stage.kind === 'home' ? 'page' : undefined}><MapIcon aria-hidden="true" />Overview</button>
        <button type="button" className="kc-nb" onClick={() => dispatch({ type: 'BACK' })} disabled={state.stack.length < 2}><ArrowLeft aria-hidden="true" />Back</button>
        <div className="kc-chips-held" aria-label="Held activities">{heldEls}</div>
        <div className="kc-tools" role="group" aria-label="Household tools">
          {bottomTool('Call', 'kidsPhone', Phone, () => dispatch({ type: 'OPEN', stage: { kind: 'calling' } }), 'Call — kidsPhone', stage.kind === 'calling')}
          {bottomTool('Groceries', null, ShoppingCart, p.tools.onGroceries)}
          {bottomTool('Recipes', null, ChefHat, p.tools.onRecipes)}
          {bottomTool('More', null, MoreHorizontal, () => setMoreOpen((o) => !o), 'More', moreOpen)}
        </div>
        <TellSymphonyPill tell={tell} />
        <div className="kc-next" aria-label="Next">
          <small>NEXT</small>
          {next
            ? <b>{next.time} · {next.title}{next.owners.length ? ` · ${next.owners.map((id) => memberById(id)?.name).filter(Boolean).join(', ')}` : ''}</b>
            : <b className="kc-muted">Nothing else today</b>}
        </div>
        {moreOpen && (
          <div className="kc-sheet" role="dialog" aria-label="More">
            <div className="kc-sheet-head">
              <h2>More</h2>
              <button type="button" className="kc-btn kc-icon-btn" aria-label="Close More" onClick={() => setMoreOpen(false)}><X aria-hidden="true" /></button>
            </div>
            <div className="kc-sheet-grid">
              {p.tools.more.map(({ id, label, sub, icon: Icon, onSelect }) => (
                <button key={id} type="button" className="kc-sheet-btn" onClick={() => { setMoreOpen(false); onSelect() }}>
                  <Icon aria-hidden="true" /><span><b>{label}</b>{sub && <small>{sub}</small>}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </nav>
    </div>
  )
}
