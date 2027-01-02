import { useMemo, type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'
import { MessageCircle, Utensils } from 'lucide-react'
import type { TimelineItem } from '@/types/timeline'
import type { FamilyMember, FamilyMemberColor } from '@/types/family'
import { FAMILY_COLORS } from '@/types/family'
import type { ForwardItem } from '@/lib/today/forwardLook'
import { agendaEntries } from '@/lib/today/agenda'
import { routineClashes, type RoutineClash } from '@/lib/today/routineClash'
import { sameThing, type PairKind } from '@/lib/today/sameThing'
import { displayTitle } from '@/lib/today/displayTitle'
import { formatTimeLong } from '@/lib/timeUtils'
import { useTravelTime } from '@/hooks/useTravelTime'
import { travelKey, useTravelChoice } from '@/lib/travelChoice'
import { WeatherChip } from '@/components/schedule/WeatherChip'
import { TodayListsLine } from '@/components/schedule/TodayListsLine'
import { comingUpWhen } from '@/components/schedule/TodayComingUp'
import { overlapsOf } from '@/components/schedule/TodayAgenda'
import { useAssistantLauncher } from '@/contexts/AssistantLaunchContext'
import { useSceneryPreferences } from '@/hooks/useSceneryPreferences'
import { requestQuickAdd } from '@/lib/quickAddSignal'
import { TellSymphonyBar } from '@/shell/TellSymphonyBar'
import { AppMenu } from '../layout/AppMenu'
import { PictureStepper } from './PictureSky'
import type { DomainId } from '@/lib/domains'
import { NO_FILTER, shows, type Filterable, type PageFilter } from '@/lib/today/pageFilter'
import { TodayWork } from './TodayWork'
import '@/styles/today-picture.css'
import '@/styles/today-kiosk.css'

export interface PictureSpecial { eventId: string; who: string; special: string; context?: DomainId | null }

export interface TodayPictureProps {
  sample?: boolean
  userId?: string | null
  members?: FamilyMember[]
  meId?: string | null
  viewedDate: Date
  isToday: boolean
  now: Date
  /** The day in one sentence (daySentence.ts). */
  email?: ReactNode
  sentence: ReactNode
  /** Whether the calendar could be read: a failed read is never a clear day. */
  calendarState?: 'ready' | 'loading' | 'down'
  /** What needs an answer first: approvals, a calendar to reconnect. */
  notices?: ReactNode
  /** What was prepared ahead for the day (DayPrepCard.tsx). */
  prep?: ReactNode
  /** Routines kept until they're done, from an earlier day. */
  carried?: (keep: (row: Filterable) => boolean) => ReactNode
  checkSchoolPickup?: boolean
  schoolOff?: import('@/lib/today/types').TodayData['schoolOff']
  onShowSchool?: (show: boolean) => void
  specials: PictureSpecial[]
  /** All-day things that aren't the kids' specials. */
  otherAllDay: { id: string; title: string; owners?: string[]; context?: DomainId | null }[]
  dinner: { title: string; href: string } | null
  /** The day's timed things, background routines left out. */
  dayItems: TimelineItem[]
  /** What's to do today with no time. */
  todo: TimelineItem[]
  comingUp: readonly ForwardItem[]
  loading?: boolean
  peopleOf: (item: TimelineItem) => FamilyMember[]
  /** Who a thing is for, the viewer included: decides whether a routine and
   *  something else on the day are in each other's way. */
  whoOf?: (item: TimelineItem) => readonly string[]
  /** What they said about a routine and a thing that looks like it (Keep both, or the same). */
  said?: (routineId: string, title: string) => PairKind | undefined
  /** The controls on a thing's own card (CardActions.tsx). */
  actionsFor?: (item: TimelineItem) => ReactNode
  /** Skip a routine on the viewed day only. */
  onSkipRoutine?: (item: TimelineItem) => void
  onSelect: (id: string) => void
  onToggleDone: (item: TimelineItem) => void
  /** To-do rows that can be dragged into an order, and what a drop does. */
  canMoveTodo?: (item: TimelineItem) => boolean
  onMoveTodo?: (activeId: string, overId: string) => void
  onOpenTask: (id: string) => void
  onDateChange: (date: Date) => void
  /** Open this day as pictures beside a conversation (LiveDay.tsx). */
  onTalkThrough?: () => void
  /** Unprocessed captures waiting in the Inbox; the sky bar's Inbox button shows it. */
}

function shiftDay(d: Date, by: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + by)
}

export function Person({ member }: { member: FamilyMember }) {
  const c = FAMILY_COLORS[member.color as FamilyMemberColor] ?? FAMILY_COLORS.blue
  return <span className={`tp-person ${c.bg} ${c.text}`}>{member.name.split(' ')[0]}</span>
}

function StopCard({ item, start, end, hasEnd, people, overlap, past, actions, onSelect }: {
  item: TimelineItem; start: Date; end: Date; hasEnd: boolean; people: FamilyMember[]
  overlap?: { minutes: number; with: string }; past: boolean; actions?: ReactNode
  onSelect: (id: string) => void
}) {
  const [travelChoice] = useTravelChoice(travelKey(item))
  const travel = useTravelTime(item, { enabled: !item.completed && !past, mode: travelChoice })
  const title = displayTitle(item.title)
  const done = item.completed || !!item.skipped
  return (
    <li className={`tp-stop is-event${overlap ? ' has-overlap' : ''}${done ? ' is-done' : ''}${past ? ' is-past' : ''}`}>
      <button type="button" className="tp-stop-open" onClick={() => onSelect(item.id)}
        aria-label={`${title}, ${formatTimeLong(start)}${hasEnd ? ` to ${formatTimeLong(end)}` : ''}${done ? ', done' : ''}`}>
        <span className="tp-stop-time">{formatTimeLong(start)}{hasEnd ? ` – ${formatTimeLong(end)}` : ''}</span>
        <span className="tp-stop-title">{title}</span>
        {item.subtitle && <span className="tp-stop-line">{item.subtitle}</span>}
        {item.location && <span className="tp-stop-line">{item.location}</span>}
        {travel && <span className="tp-stop-line">{travel}</span>}
        {overlap && <span className="tp-stop-warn">Overlaps {overlap.with} by {overlap.minutes} min</span>}
        {people.length > 0 && !actions && <span className="tp-stop-foot">{people.map((m) => <Person key={m.id} member={m} />)}</span>}
      </button>
      {actions}
    </li>
  )
}

/**
 * Today, laid out like the kitchen wall (KitchenFocus; Scott, 2026-12-31:
 * "look pretty much exactly like the kiosk, with the calendar in the right
 * strip and content/tasks/other important information in the main viewport
 * on the left"). The park with the clock, what's next and the day's work on
 * it, dated work still to come folded under it; a paper strip with the
 * calendar and dinner.
 */
export function TodayPicture(props: TodayPictureProps) {
  const { viewedDate, isToday, now, sentence, specials, otherAllDay, dinner, dayItems, comingUp, loading, calendarState = 'ready', peopleOf, whoOf, onSelect, onOpenTask, onDateChange } = props
  const { openAssistant } = useAssistantLauncher()
  const { showScenery } = useSceneryPreferences()

  const entries = useMemo(() => agendaEntries(dayItems).sort((a, b) => a.start.getTime() - b.start.getTime()), [dayItems])
  const overlaps = useMemo(() => overlapsOf(entries), [entries])
  const { said } = props
  // A one-off under another name is that day's version of the routine, not in its way.
  const clashes = useMemo(() => (whoOf ? routineClashes(entries, whoOf, (r, o) => {
    const told = r.originalRoutine && said?.(r.originalRoutine.id, displayTitle(o.title))
    if (told) return told === 'same'
    return !!r.startTime && !!o.startTime && sameThing({ title: r.title, start: r.startTime }, { title: o.title, start: o.startTime })
  }) : new Map<string, RoutineClash>()), [entries, whoOf, said])
  const events = entries.filter(e => e.item.type === 'event')
  // What the day is built around: the calendar, and anything else with a start and an end.
  const plans = entries.filter(e => e.item.type === 'event' || (e.item.type === 'task' && e.hasEnd && !e.item.allDay))
  const timed = entries.filter(e => e.item.type !== 'event')

  // Narrowed by person or area. The line at the top stays the whole day's, so
  // the next thing is never filtered out of sight.
  const [filter, setFilter] = useState<PageFilter>(NO_FILTER)
  const keep = (row: Filterable) => shows(row, filter, props.meId)
  const shownEvents = events.filter((e) => keep({ owners: peopleOf(e.item).map((m) => m.id), context: e.item.context, event: true }))
  const allDay = otherAllDay.filter((e) => keep({ owners: e.owners ?? [], context: e.context, event: true }))
  const shownSpecials = specials.filter((s) => keep({ owners: (props.members ?? []).filter((m) => m.name.split(' ')[0] === s.who).map((m) => m.id), context: s.context ?? 'family', event: true }))
  const coming = comingUp.filter((c) => keep({ owners: c.owners ?? [], context: c.context }))
  const offCalendar = events.length + otherAllDay.length + specials.length - shownEvents.length - allDay.length - shownSpecials.length

  const next = plans.find(e => !isToday || (e.end > now && !e.item.completed && !e.item.skipped))
  const under = !!next && isToday && next.start <= now
  const weekday = viewedDate.toLocaleDateString('en-US', { weekday: 'long' })
  const dateWords = viewedDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
  const dayName = isToday ? 'Today' : weekday
  const label = !next ? dayName
    : under ? `Now${next.hasEnd ? ` · Until ${formatTimeLong(next.end)}` : ''}`
    : `${isToday ? 'Up next' : 'First'} · ${formatTimeLong(next.start)}`
  const quiet = calendarState === 'down' ? 'Can’t reach the calendar right now'
    : calendarState === 'loading' || loading ? 'Loading your day…'
    : null
  const headline = next ? displayTitle(next.item.title) : quiet ?? (plans.length ? 'No more plans' : 'No plans')
  const clock = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).split(/\s/)

  return (
    <div className="tp-page tp-today tk" data-testid="today-picture">
      <main className={`tk-scene${showScenery ? ' has-photo' : ''}`} aria-label={`${weekday}, ${dateWords}`}>
        <div className="tp-sky-bar"><AppMenu /></div>
        <header className="tk-head">
          <div>
            {isToday && <div className="tk-clock">{clock[0]}<small>{clock[1]}</small></div>}
            <div className="tk-dateline">
              <h1 className="tk-date">{weekday}, {dateWords}</h1>
              <PictureStepper step={{
                prevLabel: 'Previous day', nextLabel: 'Next day',
                onPrev: () => onDateChange(shiftDay(viewedDate, -1)), onNext: () => onDateChange(shiftDay(viewedDate, 1)),
                back: isToday ? undefined : { label: 'Today', onBack: () => onDateChange(new Date()) },
              }} />
            </div>
          </div>
          {isToday && !props.sample && <div className="tk-weather"><WeatherChip now={now} /></div>}
        </header>
        <div className="tk-focus">
          <div className="tk-label">{sentence ? dayName : label}</div>
          {sentence
            ? <p className="tk-headline">{sentence}</p>
            : next
              ? <button type="button" className="tk-headline" onClick={() => onSelect(next.item.id)}>{headline}</button>
              : <p className="tk-headline">{headline}</p>}
          {!sentence && next?.item.location && <p className="tk-detail">{next.item.location}</p>}
          {props.onTalkThrough && <button type="button" className="tk-through" onClick={props.onTalkThrough}><MessageCircle size={20} aria-hidden="true" />Talk through the day</button>}
          {props.email && <p className="tk-detail">{props.email}</p>}
        </div>
        {props.notices && <div className="tk-notices">{props.notices}</div>}
        <div className="tk-list">
          {props.prep && <div className="tk-prep">{props.prep}</div>}
          <TodayWork key={JSON.stringify([props.userId, viewedDate.toDateString()])} page={props} timed={timed} clashes={clashes} overlaps={overlaps} filter={filter} onFilter={setFilter} />
          {/* Dated work, so it stays with the work: the strip is the calendar's (Scott, 2027-01-01). */}
          {coming.length > 0 && <details className="tp-finished tk-coming" open={coming.some((c) => c.pickupConflict) || undefined}>
            <summary>{coming.length} coming up</summary>
            <ul>
              {coming.map((c, i) => {
                const words = <>{c.pickupConflict && <strong>No school · Check pickup · </strong>}{displayTitle(c.title)}</>
                return <li key={c.id ?? `${c.title}-${i}`}>
                  <span>{comingUpWhen(c)}</span>
                  {c.id ? <button type="button" onClick={() => onOpenTask(c.id!)}>{words}</button> : <b>{words}</b>}
                </li>
              })}
            </ul>
          </details>}
          {props.carried?.(keep)}
        </div>
        <div className="tk-talk">
          <TellSymphonyBar onSend={(message) => openAssistant({ message, autoSend: true })} onAdd={requestQuickAdd} />
        </div>
      </main>

      <aside className="tk-side" aria-label="Calendar and dinner">
        <section aria-label="On the calendar" className="tk-cal">
          <h2 id="tp-day">{dayName}</h2>
          {(allDay.length > 0 || shownSpecials.length > 0) && <ul className="tk-allday">
            {allDay.map((ev) => <li key={ev.id}><button type="button" onClick={() => onSelect(ev.id)}>{displayTitle(ev.title)}</button></li>)}
            {shownSpecials.map((s) => <li key={`${s.eventId}-${s.who}`}><button type="button" onClick={() => onSelect(s.eventId)}>{s.who} has {s.special}</button></li>)}
          </ul>}
          {props.schoolOff && props.onShowSchool && (
            <div className="tk-school">
              <span>{!otherAllDay.some(e => e.title === props.schoolOff?.reason) && props.schoolOff.reason + ' · '}
                {props.schoolOff.shown ? 'Showing the usual school day.' : 'School routines are off.'}</span>{' '}
              <button type="button" onClick={() => props.onShowSchool?.(!props.schoolOff?.shown)}>
                {props.schoolOff.shown ? 'Use break schedule' : 'Show for this day'}
              </button>
            </div>
          )}
          {shownEvents.length === 0
            ? <p className="tk-quiet">{quiet ?? (events.length ? 'Nothing here that matches' : 'No timed appointments')}</p>
            : <ol className="tk-events">
              {shownEvents.map((e) => (
                <StopCard key={e.item.id} item={e.item} start={e.start} end={e.end} hasEnd={e.hasEnd}
                  people={peopleOf(e.item)} overlap={overlaps.get(e.item.id)}
                  past={isToday && e.end.getTime() < now.getTime()} actions={props.actionsFor?.(e.item)} onSelect={onSelect} />
              ))}
            </ol>}
          {offCalendar > 0 && <p className="tk-off">{offCalendar} more on the calendar. <button type="button" onClick={() => setFilter(NO_FILTER)}>Show them</button></p>}
        </section>
        <div className="tk-lists"><TodayListsLine /></div>
        {dinner && <Link to={dinner.href} className="tk-meal">
          <span><Utensils aria-hidden="true" />{isToday ? 'Tonight' : 'Dinner'}</span>
          <b>{dinner.title}</b>
        </Link>}
      </aside>
    </div>
  )
}
