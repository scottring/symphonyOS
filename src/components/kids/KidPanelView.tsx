// One kid's tablet, rebuilt (Scott, 2026-12-10): the kid's wake-up and
// go-to-sleep routines as a colourful list of pictures, and their room lights.
// Nothing else: no trail, no "next" or "later", no timer, no thought catcher.
//
//   * Each step is a row: its picture in a bright tile, its words, and a big
//     circle. Tap the circle to check it off (a cheer and confetti); tap again
//     to undo.
//   * Tap the picture or the words for the close-up: one step filling the
//     screen with a big "I did it", which moves on to the next step, so a kid
//     who does best one thing at a time can go through the whole routine there.
//   * The routine for the time of day shows first (wake-up before noon); the
//     tabs at the bottom switch to the other one, and to the kid's checklist
//     when they have one: during the day, then at night, its night steps the
//     same steps as in go-to-sleep (ticking one ticks both).
//   * A "Dry or wet?" step (Kaleb's checklist, 2026-12-11) has two buttons
//     in place of the circle: Dry and Wet, the same colour and the same
//     "Got it!" either way. Tap the answer again to take it back.
//   * Lights opens this tablet's own room lights. All off / All on beside it
//     switches every one of them in one tap (Scott, 2026-12-23).
//   * Something new each day (2026-12-23): a critter rides the progress bar,
//     with its own confetti and cheers, and finishing the list opens a joke.
//   * A kid with private steps can tap their badge to hide them when friends
//     are here; holding it brings them back. The route hides them.
//   * On a day a grown-up has started (Scott, 2026-12-31): "My day" leads the
//     tabs, with what is now, what is next and tomorrow (KidDayBoard). This
//     brings "next" back for those days only.
//   * The way out for grown-ups is hidden in the clock: hold it, then answer a
//     sum.
//
// Presentational: the route passes the routines, the clock and the handlers;
// the preview passes fixed ones.

import { createElement, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowUp, Backpack, Bed, BellRing, BookOpen, Calculator, CalendarDays, EyeOff, ChevronLeft, ChevronRight, Droplets, Footprints, GlassWater, Hand, HandPlatter,
  Lightbulb, ListChecks, Power, Moon, Sun, Music, PawPrint, Pencil, Pill, Puzzle, Shirt, ShoppingBasket, ShowerHead, Smile, Sparkles, Sunrise, Toilet, ToyBrick,
  Trash2, Utensils, Wind, type LucideIcon,
} from 'lucide-react'
import { clockLabel, type KidCheckSection, type KidRoutine, type KidRoutineKind, type KidRoutines, type KidStep, type NightMark } from '@/lib/kids/kidPanelModel'
import { stepIcon, type StepIcon } from '@/lib/kids/stepIcon'
import { jokeFor, themeFor, type KidJoke, type KidTheme } from '@/lib/kids/kidSurprise'
import type { KidRoomLights } from '@/hooks/useKidRoomLights'
import { dayLeads, type KidDay } from '@/lib/kids/kidDay'
import type { KidDeal } from '@/lib/kids/kidDeals'
import { localYmd } from '@/lib/kids/kidNights'
import { KidDayBoard } from './KidDayBoard'
import { KidLightsSheet } from './KidLightsSheet'

export interface KidPanelMember { id: string; name: string; color: string }

export interface KidPanelViewProps {
  member: KidPanelMember
  routines: KidRoutines
  now: Date
  onToggle: (step: KidStep, done: boolean) => void
  /** A "Dry or wet?" step answered (null: the answer taken back). */
  onNight?: (step: KidStep, mark: NightMark | null) => void
  /** The preview opens a sheet or a close-up for its screenshot. */
  initialSheet?: 'grownups' | 'lights' | null
  initialCloseUp?: string | null
  /** The day a grown-up started for today, the deals to show, and screen time
   *  for today and saved for tomorrow. Absent: no "My day". */
  day?: { plan: KidDay | null; today: number; tomorrow?: number; deals?: KidDeal[] } | null
  /** Agreeing to a deal; false when it changed meanwhile. */
  onAgree?: (deal: KidDeal) => Promise<boolean>
  /** The preview opens on a list other than the time of day's. */
  initialPick?: KidRoutineKind | 'day' | null
  /** Leaving kid mode: a grown-up holds the clock and answers a question.
   *  `note` says what leaving does here. Absent: no way out from the screen. */
  exit?: { note: string; onExit: () => void | Promise<void> }
  /** The kid's own room lights. Absent or null: no lights button (none given
   *  to this tablet). `onOpenChange` lets the route read the lights more often
   *  while the sheet is up. */
  lights?: { room: KidRoomLights; onOpenChange?: (open: boolean) => void } | null
  /** Only for a kid with private steps: whether they're hidden for guests,
   *  and the badge's tap (hide) and hold (show again). */
  privacy?: { guests: boolean; choose: (hide: boolean) => void } | null
}

/** Each kid's colour, worked out here rather than with color-mix(), which
 *  the Fire tablets' older browsers don't have. `deep` carries white text. */
interface KidPalette { bright: string; deep: string; tint: string; wash: string; shadow: string }
const KID_PALETTES: Record<string, KidPalette> = {
  blue: { bright: '#3d8bff', deep: '#1f5fd1', tint: '#dbe9ff', wash: '#eef4ff', shadow: '#173f8f' },
  purple: { bright: '#9b6bff', deep: '#6d3fd6', tint: '#ebe1ff', wash: '#f5f0ff', shadow: '#4a2896' },
  green: { bright: '#2fc46b', deep: '#198a46', tint: '#d6f5e2', wash: '#eefbf3', shadow: '#0f5c2e' },
  orange: { bright: '#ff8a3d', deep: '#d4570f', tint: '#ffe3cf', wash: '#fff4ea', shadow: '#8f3a08' },
  pink: { bright: '#ff5fa8', deep: '#cf2f7b', tint: '#ffdcec', wash: '#fff1f7', shadow: '#8a1d51' },
  teal: { bright: '#1fc7b4', deep: '#0d8a7c', tint: '#d2f4ef', wash: '#ecfbf8', shadow: '#075c52' },
}

const STEP_ICONS: Record<StepIcon, LucideIcon> = {
  trash: Trash2, pullup: ArrowUp, hamper: ShoppingBasket, towel: Wind, floor: Droplets, shower: ShowerHead, teeth: Smile,
  toilet: Toilet, wash: Hand, dressed: Shirt, shoes: Footprints, bag: Backpack, bed: Bed, breakfast: Utensils,
  dishes: HandPlatter, read: BookOpen, music: Music, lights: Moon, pet: PawPrint, math: Calculator, homework: Pencil,
  medicine: Pill, tidy: ToyBrick, puzzle: Puzzle, water: GlassWater, alarm: BellRing, step: Sparkles,
}

/** A colour for each kind of step, so the list reads as pictures at a glance:
 *  the bathroom things are blues, clothes purple, bed and night indigo, food
 *  warm. [tile, picture]. */
const STEP_COLOURS: Record<StepIcon, [string, string]> = {
  teeth: ['#d6f0ff', '#1279c4'], shower: ['#d2f4ef', '#0d8a7c'], towel: ['#d2f4ef', '#0d8a7c'], floor: ['#d6f0ff', '#1279c4'],
  wash: ['#d6f0ff', '#1279c4'], toilet: ['#fff2c2', '#a86a00'], pullup: ['#fff2c2', '#a86a00'], trash: ['#e6ecef', '#4a5a66'],
  hamper: ['#ffe3cf', '#c2520c'], dressed: ['#ebe1ff', '#6d3fd6'], shoes: ['#ebe1ff', '#6d3fd6'], bag: ['#d6f5e2', '#198a46'],
  bed: ['#e0e4ff', '#3d47b8'], lights: ['#e0e4ff', '#3d47b8'], alarm: ['#ffdcec', '#cf2f7b'], read: ['#ffe8c7', '#b8650a'],
  music: ['#ffdcec', '#cf2f7b'], breakfast: ['#ffe0d6', '#cc4318'], dishes: ['#ffe0d6', '#cc4318'], water: ['#d6f0ff', '#1279c4'],
  pet: ['#f3e6d6', '#8a5a2b'], math: ['#d6f5e2', '#198a46'], homework: ['#d6f5e2', '#198a46'], medicine: ['#ffdcec', '#cf2f7b'],
  tidy: ['#fff2c2', '#a86a00'], puzzle: ['#ebe1ff', '#6d3fd6'], step: ['#fff2c2', '#a86a00'],
}

const ROUTINE_NAMES: Record<KidRoutineKind, string> = { wake: 'Wake up', sleep: 'Going to sleep', check: 'Checklist' }
const ROUTINE_ICONS: Record<KidRoutineKind, LucideIcon> = { wake: Sunrise, sleep: Moon, check: ListChecks }
const KINDS: KidRoutineKind[] = ['wake', 'sleep', 'check']
const SECTION_NAMES: Record<KidCheckSection, string> = { wake: 'When you wake up', day: 'During the day', night: 'At night' }
/** Under a Dry or wet step, so it's plain which night it asks about. */
const NIGHT_WHEN = 'About last night'
const ALL_DONE: Record<KidRoutineKind, string> = { wake: 'All done. Have a great day!', sleep: 'All done. Sleep tight!', check: 'All done. Great job!' }
const CHEERS = ['Nice!', 'You did it!', 'Way to go!', 'Awesome!', 'Yes!', 'Boom!']
const CONFETTI = 14
const HOLD_MS = 2000

/** "Thursday morning", "Thursday night". */
function partOfDay(now: Date): string {
  const h = now.getHours()
  const part = h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 19 ? 'evening' : 'night'
  return `${now.toLocaleDateString('en-US', { weekday: 'long' })} ${part}`
}

/** The picture comes from the words a kid reads ("Shower", not the towel in
 *  "walk there in your towel"), else from the whole name ("Upstairs, brush
 *  teeth" is the teeth). */
export function stepKind(step: Pick<KidStep, 'head' | 'title' | 'night'>): StepIcon {
  if (step.night) return 'bed'
  const k = stepIcon(step.head)
  return k === 'step' ? stepIcon(step.title) : k
}

function Tile({ step, className }: { step: KidStep; className: string }) {
  const kind = stepKind(step)
  const [bg, ink] = STEP_COLOURS[kind]
  return (
    <span className={className} style={{ background: bg, color: ink }}>
      {createElement(STEP_ICONS[kind], { 'aria-hidden': true })}
    </span>
  )
}

/** A burst of confetti and a cheer when something is ticked off. Shown for a
 *  moment, never in the way: it takes no taps. */
function Cheer({ word, bits }: { word: string; bits: string[] }) {
  return (
    <div className="kk-cheer" aria-hidden="true">
      {Array.from({ length: CONFETTI }, (_, i) => (i % 2
        ? <i key={i} className="is-bit" style={{ ['--i' as string]: i }}>{bits[((i - 1) / 2) % bits.length]}</i>
        : <i key={i} style={{ ['--i' as string]: i }} />))}
      <span className="kk-cheer-word">{word}</span>
    </div>
  )
}

/** The kid's badge. With private steps, a tap hides them for guests and a
 *  two-second hold shows them again: a friend's tap can't bring them back.
 *  Its label doesn't say what is hidden. */
function Badge({ name, privacy }: { name: string; privacy: KidPanelViewProps['privacy'] }) {
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Letting go after a hold is a click too; it mustn't hide them again.
  const held = useRef(false)
  const end = () => { if (hold.current) clearTimeout(hold.current); hold.current = null }
  useEffect(() => end, [])
  const letter = name.slice(0, 1).toUpperCase()
  if (!privacy) return <span className="kk-face" aria-hidden="true">{letter}</span>
  return (
    <button type="button" className="kk-face" aria-pressed={privacy.guests}
      aria-label={privacy.guests ? 'Friends are here. Press and hold when they’ve gone' : 'Friends are here'}
      onClick={() => { if (!held.current && !privacy.guests) privacy.choose(true) }}
      onPointerDown={() => { end(); held.current = false; if (privacy.guests) hold.current = setTimeout(() => { held.current = true; privacy.choose(false) }, HOLD_MS) }}
      onPointerUp={end} onPointerLeave={end} onPointerCancel={end} onContextMenu={(e) => e.preventDefault()}>
      {letter}
      {privacy.guests && <span className="kk-face-mark"><EyeOff aria-hidden="true" /></span>}
    </button>
  )
}

/** The day's joke, opened by finishing the list. */
function Joke({ joke }: { joke: KidJoke }) {
  const [told, setTold] = useState(false)
  return (
    <button type="button" className="kk-joke" onClick={() => setTold((t) => !t)}>
      <span>{told ? joke.answer : joke.ask}</span>
      <small>{told ? 'Ha! Again?' : 'Tap for the answer'}</small>
    </button>
  )
}

function Star() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3-4.6-4.4 6.3-.9z" fill="currentColor" /></svg>
}

function Check() {
  return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

const NIGHT_CHOICES: { mark: NightMark; label: string; Icon: LucideIcon }[] = [
  { mark: 'dry', label: 'Dry', Icon: Sun },
  { mark: 'wet', label: 'Wet', Icon: Droplets },
]

/** Dry and Wet: two buttons alike in every way but their words. */
function NightChoice({ step, onNight, big = false }: { step: KidStep; onNight: (s: KidStep, mark: NightMark | null) => void; big?: boolean }) {
  const mark = step.night?.mark ?? null
  return (
    <div className={`kk-night${big ? ' is-big' : ''}`} role="group" aria-label={step.head}>
      {NIGHT_CHOICES.map(({ mark: m, label, Icon }) => (
        <button key={m} type="button" className="kk-night-btn" aria-pressed={mark === m} onClick={() => onNight(step, mark === m ? null : m)}>
          <Icon aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  )
}

/** Ignore more taps this long, so a double tap doesn't undo itself. */
const ALL_LIGHTS_REST_MS = 1500

/** Every light in the room, one tap: off if any is on, else on (each comes
 *  back as it was). Every reachable light is asked, not only those that look
 *  different, so the room ends up as the button said even if a light was
 *  switched elsewhere since the last look. */
function AllLightsButton({ room }: { room: KidRoomLights }) {
  const [resting, setResting] = useState(false)
  useEffect(() => {
    if (!resting) return
    const t = setTimeout(() => setResting(false), ALL_LIGHTS_REST_MS)
    return () => clearTimeout(t)
  }, [resting])
  const reachable = room.lights.filter((l) => !l.unavailable)
  const anyOn = reachable.some((l) => l.on)
  return (
    <button type="button" className={`kk-lights-btn kk-all-lights${anyOn ? '' : ' is-off'}`} aria-label={anyOn ? 'Turn all lights off' : 'Turn all lights on'}
      disabled={room.quiet || reachable.length === 0}
      onClick={() => {
        if (resting) return
        setResting(true)
        for (const l of reachable) room.change(l.id, { on: !anyOn })
      }}>
      <Power aria-hidden="true" />
      <span>{anyOn ? 'All off' : 'All on'}</span>
    </button>
  )
}

export function KidPanelView({ member, routines, now, onToggle, onNight: onNightProp, initialSheet = null, initialCloseUp = null, initialPick = null, day = null, onAgree, exit, lights = null, privacy = null }: KidPanelViewProps) {
  const pal = KID_PALETTES[member.color] ?? KID_PALETTES.teal
  const palette = {
    ['--kid' as string]: pal.deep, ['--kid-bright' as string]: pal.bright, ['--kid-tint' as string]: pal.tint,
    ['--kid-wash' as string]: pal.wash, ['--kid-shadow' as string]: pal.shadow,
  }

  // The routine on screen: the one for the time of day until the kid picks
  // the other; back to the time of day's one when that changes (noon).
  const [picked, setPicked] = useState<KidRoutineKind | 'day' | null>(initialPick)
  // A deal still to agree to comes first; once agreed the kid stays here until
  // they pick a list.
  const today = localYmd(now)
  const toAgree = !!day?.deals?.some((d) => !d.agreed && !d.outcome && d.day === today)
  const leads: KidRoutineKind | 'day' | null = day && (dayLeads(day.plan, now) || toAgree || !routines.showing) ? 'day' : routines.showing
  const showing = useRef(leads)
  const stay = useRef(false)
  useEffect(() => {
    if (showing.current === leads) return
    showing.current = leads
    setPicked(stay.current ? 'day' : null)
  }, [leads])
  const onDay = !!day && (picked ?? leads) === 'day'
  const kind = picked && picked !== 'day' && routines[picked] ? picked : routines.showing
  const routine = kind ? routines[kind] : null

  const theme = themeFor(member.id, now)
  const cheerWords = [...theme.cheers, ...CHEERS]

  const [sheet, setSheet] = useState<'grownups' | 'lights' | null>(initialSheet)
  const onLightsOpen = lights?.onOpenChange
  useEffect(() => { onLightsOpen?.(sheet === 'lights') }, [sheet, onLightsOpen])
  const [closeUp, setCloseUp] = useState<string | null>(initialCloseUp)

  // The way out is hidden from kids: hold the clock for two seconds.
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null)
  const endHold = () => { if (hold.current) clearTimeout(hold.current); hold.current = null }
  const startHold = () => { endHold(); hold.current = setTimeout(() => setSheet('grownups'), HOLD_MS) }
  useEffect(() => endHold, [])

  // The cheer: a new one each tick, gone again in under two seconds.
  const [cheer, setCheer] = useState<{ n: number; word: string } | null>(null)
  const cheers = useRef(0)
  useEffect(() => {
    if (!cheer) return
    const t = setTimeout(() => setCheer(null), 1800)
    return () => clearTimeout(t)
  }, [cheer])

  const tick = (step: KidStep) => {
    if (step.done) { onToggle(step, false); return }
    onToggle(step, true)
    const n = cheers.current++
    setCheer({ n, word: cheerWords[n % cheerWords.length] })
  }

  const agree = async (deal: KidDeal) => {
    stay.current = true
    const ok = await onAgree!(deal).finally(() => { stay.current = false })
    if (ok) { setPicked('day'); const n = cheers.current++; setCheer({ n, word: 'It’s a deal!' }) }
    return ok
  }

  // Either answer gets the same cheer: telling is the step, not being dry.
  const night = (step: KidStep, mark: NightMark | null) => {
    onNightProp?.(step, mark)
    if (!mark) return
    const n = cheers.current++
    setCheer({ n, word: 'Got it!' })
  }

  const clock = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '')
  const closeStep = routine && closeUp ? routine.steps.find((s) => s.key === closeUp) ?? null : null
  const tabs = KINDS.filter((k) => routines[k])
  const tabCount = tabs.length + (day ? 1 : 0)
  const tabbed = tabCount > 1

  return (
    <div className={`kid-kiosk${tabbed ? ' has-tabs' : ''}`} style={palette}>
      <header className="kk-head">
        <Badge name={member.name} privacy={privacy} />
        <div className="kk-head-words">
          <h1>{member.name}</h1>
          <p>{partOfDay(now)}</p>
        </div>
        {lights && <AllLightsButton room={lights.room} />}
        {lights && (
          <button type="button" className="kk-lights-btn kk-each-light" aria-label="Lights" onClick={() => setSheet('lights')}>
            <Lightbulb aria-hidden="true" />
            <span>Lights</span>
          </button>
        )}
        {exit ? (
          <button
            type="button"
            className="kk-clock"
            aria-label={`${clock}. For grown-ups: press and hold`}
            onPointerDown={startHold}
            onPointerUp={endHold}
            onPointerLeave={endHold}
            onPointerCancel={endHold}
            onContextMenu={(e) => e.preventDefault()}
          >
            {clock}
          </button>
        ) : <span className="kk-clock">{clock}</span>}
      </header>

      <main className="kk-main">
        {onDay ? <KidDayBoard day={day!.plan} ymd={today} today={day!.today} tomorrow={day!.tomorrow ?? 0} now={now} deals={day!.deals} onAgree={onAgree && agree} /> : routine ? (
          <RoutineList routine={routine} theme={theme} joke={jokeFor(member.id, now, routine.kind)} onTick={tick} onNight={night} onOpen={(s) => setCloseUp(s.key)} />
        ) : (
          <section className="kk-none">
            <span className="kk-none-icon"><Moon aria-hidden="true" /></span>
            <h2>No routines today</h2>
            <p>A grown-up can add your wake-up and go-to-sleep routines in Symphony.</p>
          </section>
        )}
      </main>

      {tabbed && (
        <nav className={`kk-tabs${tabCount > 2 ? ' is-three' : ''}${tabCount > 3 ? ' is-four' : ''}${onDay ? ' on-day' : ''}`} aria-label="My routines">
          {day && (
            <button type="button" className="kk-tab is-day" aria-pressed={onDay} onClick={() => { setPicked('day'); setCloseUp(null) }}>
              <CalendarDays aria-hidden="true" />
              <span className="kk-tab-name">My day</span>
            </button>
          )}
          {tabs.map((k) => {
            const r = routines[k]!
            const Icon = ROUTINE_ICONS[k]
            const all = r.doneCount === r.steps.length
            return (
              <button key={k} type="button" className={`kk-tab is-${k}`} aria-pressed={!onDay && kind === k} onClick={() => { setPicked(k); setCloseUp(null) }}>
                <Icon aria-hidden="true" />
                <span className="kk-tab-name">{ROUTINE_NAMES[k]}</span>
                <span className="kk-tab-count">{all ? <Star /> : null}{r.doneCount}/{r.steps.length}</span>
              </button>
            )
          })}
        </nav>
      )}

      {closeStep && routine && (
        <CloseUp
          routine={routine}
          step={closeStep}
          onTick={(s) => {
            const wasDone = s.done
            tick(s)
            if (wasDone) return
            // On to the next step not yet done, or back to the list when that was the last.
            const i = routine.steps.indexOf(s)
            const nextOpen = [...routine.steps.slice(i + 1), ...routine.steps.slice(0, i)].find((x) => !x.done)
            setCloseUp(nextOpen ? nextOpen.key : null)
          }}
          onNight={(s, mark) => {
            night(s, mark)
            if (!mark || s.night?.mark) return
            const i = routine.steps.indexOf(s)
            const nextOpen = [...routine.steps.slice(i + 1), ...routine.steps.slice(0, i)].find((x) => !x.done)
            setCloseUp(nextOpen ? nextOpen.key : null)
          }}
          onGo={(s) => setCloseUp(s.key)}
          onClose={() => setCloseUp(null)}
        />
      )}

      {cheer && <Cheer key={cheer.n} word={cheer.word} bits={theme.bits} />}

      {sheet === 'lights' && lights && <KidLightsSheet room={lights.room} onClose={() => setSheet(null)} />}
      {sheet === 'grownups' && exit && <GrownUpExit note={exit.note} onExit={exit.onExit} onClose={() => setSheet(null)} />}
    </div>
  )
}

/** Upright, a plain list longer than this goes into two columns. */
const LONG_LIST = 7

/** The routine: its name and how far along, then every step in order. A
 *  checklist with things for both day and night shows them under two
 *  headings (side by side on a tablet on its side). */
function RoutineList({ routine, theme, joke, onTick, onNight, onOpen }: {
  routine: KidRoutine
  theme: KidTheme
  joke: KidJoke
  onTick: (s: KidStep) => void
  onNight: (s: KidStep, mark: NightMark | null) => void
  onOpen: (s: KidStep) => void
}) {
  const total = routine.steps.length
  const allDone = routine.doneCount === total
  const upNext = routine.steps.find((s) => !s.done) ?? null
  const Icon = ROUTINE_ICONS[routine.kind]
  const sections = checkSections(routine)
  // Two columns on a tablet on its side: first half down the left, the rest
  // down the right. A checklist in sections: waking up and the day on the
  // left, night on the right. Each section's heading takes a row.
  const leftRows = sections ? (['wake', 'day'] as const).reduce((n, k) => n + (sections[k].length ? 1 + sections[k].length : 0), 0) : 0
  const rows = sections ? Math.max(leftRows, sections.night.length ? 1 + sections.night.length : 0) : Math.ceil(total / 2)
  // Upright, a plain list past seven steps also goes into two columns.
  const long = !sections && total > LONG_LIST
  // Keep the step to do next in sight as the done ones pile up above it.
  const list = useRef<HTMLOListElement | null>(null)
  const nextKey = upNext?.key ?? null
  useEffect(() => {
    const el = nextKey ? list.current?.querySelector<HTMLElement>('.kk-step.is-next') : null
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [nextKey, routine.kind])
  // The whole list on one screen (Scott, 2026-12-10): if it still runs past
  // the screen, step down to snug, then tight. Measured again whenever the
  // list, the ticks, the screen or the fonts change.
  const [remeasure, setRemeasure] = useState(0)
  useEffect(() => {
    const again = () => setRemeasure((n) => n + 1)
    window.addEventListener('resize', again)
    let live = true
    document.fonts?.ready.then(() => { if (live) again() }).catch(() => {})
    return () => { live = false; window.removeEventListener('resize', again) }
  }, [])
  const fitKey = `${routine.kind}|${total}|${routine.doneCount}|${remeasure}`
  const [fit, setFit] = useState({ key: fitKey, level: 0 })
  const level = fit.key === fitKey ? fit.level : 0
  useLayoutEffect(() => {
    const el = list.current
    if (!el || level >= 2) return
    if (el.scrollHeight > el.clientHeight + 1) setFit({ key: fitKey, level: level + 1 })
  }, [fitKey, level])
  const listClass = `kk-steps${long ? ' is-long' : ''}${level >= 1 ? ' is-snug' : ''}${level >= 2 ? ' is-tight' : ''}`
  const step = (s: KidStep) => {
    const i = routine.steps.indexOf(s)
    return (
      <li key={s.key} className={`kk-step${s.done ? ' is-done' : s === upNext ? ' is-next' : ''}${s.night ? ' is-night' : ''}`}>
        <button type="button" className="kk-step-open" onClick={() => onOpen(s)} aria-label={`${s.head}: see it big`}>
          <span className="kk-step-num" aria-hidden="true">{i + 1}</span>
          <Tile step={s} className="kk-step-icon" />
          <span className="kk-step-words">
            <span className="kk-step-title">{s.head}</span>
            {s.night ? <span className="kk-step-time">{NIGHT_WHEN}</span> : s.time && <span className="kk-step-time">{clockLabel(s.time)}</span>}
          </span>
        </button>
        {s.night ? <NightChoice step={s} onNight={onNight} /> : (
          <button type="button" className="kk-step-check" aria-pressed={s.done} aria-label={s.done ? `Mark ${s.head} not done` : `Mark ${s.head} done`} onClick={() => onTick(s)}>
            {s.done && <Check />}
          </button>
        )}
      </li>
    )
  }
  const heading = (section: KidCheckSection) => (
    <li key={`section-${section}`} className={`kk-section is-${section}`}><h3>{SECTION_NAMES[section]}</h3></li>
  )
  const subtitle = allDone ? 'All done!' : routine.time ? `Starts ${clockLabel(routine.time)}` : 'Tap each one when it’s done'
  return (
    <section className={`kk-routine is-${routine.kind}`} aria-label={ROUTINE_NAMES[routine.kind]}>
      <div className="kk-routine-top">
        <div className="kk-routine-head">
          <span className="kk-routine-icon"><Icon aria-hidden="true" /></span>
          <div className="kk-routine-words">
            <h2>{ROUTINE_NAMES[routine.kind]}</h2>
            <p>{subtitle}</p>
          </div>
          <span className="kk-count"><Star />{routine.doneCount} of {total}</span>
        </div>
        <Progress done={routine.doneCount} total={total} critter={theme.critter} />
        {allDone && (
          <p className="kk-routine-done" role="status"><Star />{ALL_DONE[routine.kind]}</p>
        )}
        {allDone && <Joke key={joke.ask} joke={joke} />}
      </div>
      <ol ref={list} className={`${listClass}${sections ? ' has-sections' : ''}`} style={{ ['--rows' as string]: rows }}>
        {sections ? [
          ...(['wake', 'day'] as const).flatMap((k) => (sections[k].length ? [heading(k), ...sections[k].map(step)] : [])),
          // Fillers keep "At night" at the top of the right-hand column on a
          // tablet on its side; upright they take no room.
          ...(sections.night.length ? [
            ...Array.from({ length: rows - leftRows }, (_, i) => <li key={`fill-${i}`} className="kk-fill" aria-hidden="true" />),
            heading('night'),
            ...sections.night.map(step),
          ] : []),
        ] : routine.steps.map(step)}
      </ol>
    </section>
  )
}

/** A checklist's steps by section, when it has more than one; else null (one plain list). */
function checkSections(routine: KidRoutine): Record<KidCheckSection, KidStep[]> | null {
  if (routine.kind !== 'check') return null
  const wake = routine.steps.filter((s) => s.section === 'wake')
  const day = routine.steps.filter((s) => s.section !== 'night' && s.section !== 'wake')
  const night = routine.steps.filter((s) => s.section === 'night')
  return [wake, day, night].filter((l) => l.length).length > 1 ? { wake, day, night } : null
}

/** One step, filling the screen: its picture, its words and a big "I did it". */
function CloseUp({ routine, step, onTick, onNight, onGo, onClose }: {
  routine: KidRoutine
  step: KidStep
  onTick: (s: KidStep) => void
  onNight: (s: KidStep, mark: NightMark | null) => void
  onGo: (s: KidStep) => void
  onClose: () => void
}) {
  const i = routine.steps.indexOf(step)
  const prev = routine.steps[i - 1] ?? null
  const next = routine.steps[i + 1] ?? null
  return (
    <div className="kk-overlay is-full kk-closeup-wrap" role="dialog" aria-label={step.head}>
      <div className={`kk-closeup${step.done ? ' is-done' : ''}`}>
        <div className="kk-closeup-top">
          <button type="button" className="kk-btn" onClick={onClose}><ChevronLeft aria-hidden="true" />My list</button>
          <span className="kk-closeup-count">Step {i + 1} of {routine.steps.length}</span>
        </div>
        <div className="kk-closeup-body">
          <Tile step={step} className="kk-closeup-icon" />
          <h2>{step.head}</h2>
          {step.detail && <p className="kk-closeup-detail">{step.detail}</p>}
          {step.night ? <p className="kk-closeup-time">{NIGHT_WHEN}</p> : step.time && <p className="kk-closeup-time">at {clockLabel(step.time)}</p>}
        </div>
        {step.night ? (
          <NightChoice step={step} onNight={onNight} big />
        ) : step.done ? (
          <div className="kk-closeup-done">
            <span className="kk-closeup-badge"><Check />Done!</span>
            <button type="button" className="kk-btn" onClick={() => onTick(step)}>Oops, not yet</button>
          </div>
        ) : (
          <button type="button" className="kk-done kk-did-it" onClick={() => onTick(step)}><Check />I did it</button>
        )}
        <div className="kk-closeup-nav">
          <button type="button" className="kk-btn" disabled={!prev} onClick={() => prev && onGo(prev)}><ChevronLeft aria-hidden="true" />Back</button>
          <button type="button" className="kk-btn" disabled={!next} onClick={() => next && onGo(next)}>Next<ChevronRight aria-hidden="true" /></button>
        </div>
      </div>
    </div>
  )
}

/** How far along: a fat bar that fills in the kid's colour, a star at the end. */
function Progress({ done, total, critter }: { done: number; total: number; critter: string }) {
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div className={`kk-progress${done === total && total > 0 ? ' is-full' : ''}`} aria-hidden="true">
      <span className="kk-progress-fill" style={{ width: `${pct}%` }} />
      <span className="kk-progress-critter" style={{ left: `${Math.min(86, Math.max(3, pct))}%` }}>{critter}</span>
      <span className="kk-progress-star"><Star /></span>
    </div>
  )
}

/** A question a grown-up answers in their head and a young kid cannot. */
export function gateQuestion(rand: () => number = Math.random): { a: number; b: number } {
  return { a: 3 + Math.floor(rand() * 7), b: 11 + Math.floor(rand() * 9) }
}

/** For grown-ups: answer the question to leave kid mode. */
function GrownUpExit({ note, onExit, onClose }: { note: string; onExit: () => void | Promise<void>; onClose: () => void }) {
  const [q, setQ] = useState(() => gateQuestion())
  const [answer, setAnswer] = useState('')
  const [wrong, setWrong] = useState(false)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (Number(answer.trim()) !== q.a * q.b) { setWrong(true); setAnswer(''); setQ(gateQuestion()); return }
    setBusy(true)
    try { await onExit() } finally { setBusy(false) }
  }
  return (
    <div className="kk-overlay" role="dialog" aria-label="For grown-ups" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <form className="kk-card" onSubmit={(e) => void submit(e)}>
        <h2>For grown-ups</h2>
        <p className="kk-muted kk-gate-note">{note}</p>
        <label className="kk-field">
          <span className="kk-gate-q">What is {q.a} × {q.b}?</span>
          <input className="kk-gate-input" inputMode="numeric" autoComplete="off" value={answer} onChange={(e) => { setAnswer(e.target.value); setWrong(false) }} autoFocus />
        </label>
        {wrong && <p role="alert" className="kk-error">Not quite. Try this one.</p>}
        <div className="kk-gate-actions">
          <button type="button" className="kk-btn" onClick={onClose}>Back</button>
          <button type="submit" className="kk-done" disabled={busy || !answer.trim()}>{busy ? 'Leaving…' : 'Leave kid mode'}</button>
        </div>
      </form>
    </div>
  )
}
