import { KindIcon } from '@/components/schedule/KindIcon'
import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Palette, Dumbbell, Music, BookOpen, Utensils, Star } from 'lucide-react'
import type { TimelineItem } from '@/types/timeline'
import type { FamilyMember, FamilyMemberColor } from '@/types/family'
import { FAMILY_COLORS } from '@/types/family'
import type { ForwardItem } from '@/lib/today/forwardLook'
import { agendaEntries } from '@/lib/today/agenda'
import { routineClashes, type RoutineClash } from '@/lib/today/routineClash'
import { displayTitle } from '@/lib/today/displayTitle'
import { formatTimeLong } from '@/lib/timeUtils'
import { useTravelTime } from '@/hooks/useTravelTime'
import { travelKey, useTravelChoice } from '@/lib/travelChoice'
import { WeatherChip } from '@/components/schedule/WeatherChip'
import { TodayListsLine } from '@/components/schedule/TodayListsLine'
import { comingUpWhen } from '@/components/schedule/TodayComingUp'
import { overlapsOf } from '@/components/schedule/TodayAgenda'
import { PictureSky } from './PictureSky'
import { TodayWork } from './TodayWork'
import '@/styles/today-picture.css'

export interface PictureSpecial { eventId: string; who: string; special: string }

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
  checkSchoolPickup?: boolean
  schoolOff?: import('@/lib/today/types').TodayData['schoolOff']
  onShowSchool?: (show: boolean) => void
  specials: PictureSpecial[]
  /** All-day things that aren't the kids' specials. */
  otherAllDay: { id: string; title: string }[]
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
  /** Skip a routine on the viewed day only. */
  onSkipRoutine?: (item: TimelineItem) => void
  onSelect: (id: string) => void
  onToggleDone: (item: TimelineItem) => void
  /** To-do rows that can be dragged into an order, and what a drop does. */
  canMoveTodo?: (item: TimelineItem) => boolean
  onMoveTodo?: (activeId: string, overId: string) => void
  onOpenTask: (id: string) => void
  onDateChange: (date: Date) => void
  /** Unprocessed captures waiting in the Inbox; the sky bar's Inbox button shows it. */
  inboxCount?: number
}

function shiftDay(d: Date, by: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + by)
}

export function Person({ member }: { member: FamilyMember }) {
  const c = FAMILY_COLORS[member.color as FamilyMemberColor] ?? FAMILY_COLORS.blue
  return <span className={`tp-person ${c.bg} ${c.text}`}>{member.name.split(' ')[0]}</span>
}

/** A drawn badge for a kid's special, by what it is. */
function specialIcon(special: string) {
  const s = special.toLowerCase()
  if (/art/.test(s)) return Palette
  if (/pe|gym|sport/.test(s)) return Dumbbell
  if (/music|band|chorus/.test(s)) return Music
  if (/library|read/.test(s)) return BookOpen
  return Star
}

function StopCard({ item, start, end, hasEnd, people, overlap, past, onSelect }: {
  item: TimelineItem; start: Date; end: Date; hasEnd: boolean; people: FamilyMember[]
  overlap?: { minutes: number; with: string }; past: boolean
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
        {people.length > 0 && <span className="tp-stop-foot">{people.map((m) => <Person key={m.id} member={m} />)}</span>}
      </button>
    </li>
  )
}

export function TodayPicture(props: TodayPictureProps) {
  const { viewedDate, isToday, now, sentence, specials, otherAllDay, dinner, dayItems, comingUp, loading, peopleOf, whoOf, onSelect, onOpenTask, onDateChange, inboxCount = 0 } = props

  const entries = useMemo(() => agendaEntries(dayItems).sort((a, b) => a.start.getTime() - b.start.getTime()), [dayItems])
  const overlaps = useMemo(() => overlapsOf(entries), [entries])
  const clashes = useMemo(() => (whoOf ? routineClashes(entries, whoOf) : new Map<string, RoutineClash>()), [entries, whoOf])
  const events = entries.filter(e => e.item.type === 'event')
  const timed = entries.filter(e => e.item.type !== 'event')

  const next = events.find(e => !isToday || e.end > now)
  const lead = sentence ?? (next && <a className="tp-appointment" href="#tp-day">
    {isToday && next.start <= now ? 'Now' : formatTimeLong(next.start)} · {displayTitle(next.item.title)} ↓
  </a>)
  const weekday = viewedDate.toLocaleDateString('en-US', { weekday: 'long' })
  const dateWords = viewedDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
  const hasHomeRow = !!props.schoolOff || specials.length > 0 || otherAllDay.length > 0 || !!dinner

  return (
    <div className="tp-page tp-today" data-testid="today-picture">
      <PictureSky page="today" label={`${weekday} ${dateWords}`} inboxCount={inboxCount}
        eyebrow={<>{isToday ? 'Today' : weekday}{isToday && !props.sample && <> · <WeatherChip now={now} /></>}</>}
        title={<>{weekday}, {dateWords}</>}
        sentence={props.email ? <>{lead} {props.email}</> : lead}
        step={{
          prevLabel: 'Previous day', nextLabel: 'Next day',
          onPrev: () => onDateChange(shiftDay(viewedDate, -1)), onNext: () => onDateChange(shiftDay(viewedDate, 1)),
          back: isToday ? undefined : { label: 'Today', onBack: () => onDateChange(new Date()) },
        }} />

      <div className="tp-sheet">
        <div className="tp-daily">
          <TodayWork key={JSON.stringify([props.userId, viewedDate.toDateString()])} page={props} timed={timed} clashes={clashes} overlaps={overlaps} />
          <section aria-labelledby="tp-day" className="tp-calendar">
            <h2 id="tp-day" tabIndex={-1} className="tp-h2">On the calendar</h2>
            {events.length === 0
              ? <p className="tp-quiet">{loading ? 'Loading your day…' : 'No timed appointments.'}</p>
              : <ol className="tp-stops">
                {events.map((e) => (
                  <StopCard key={e.item.id} item={e.item} start={e.start} end={e.end} hasEnd={e.hasEnd}
                    people={peopleOf(e.item)} overlap={overlaps.get(e.item.id)}
                    past={isToday && e.end.getTime() < now.getTime()} onSelect={onSelect} />
                ))}
              </ol>}
          </section>
        </div>
        <div className="tp-lower">
          {hasHomeRow && (
            <section aria-labelledby="tp-home">
              <h2 id="tp-home" className="tp-h2">At school and home</h2>
              <ul className="tp-badges">
                {specials.map((s) => {
                  const Icon = specialIcon(s.special)
                  return (
                    <li key={`${s.eventId}-${s.who}`}>
                      <button type="button" className="tp-badge" onClick={() => onSelect(s.eventId)}>
                        <span className="tp-badge-disc is-school"><Icon size={22} aria-hidden="true" /></span>
                        <span><span className="tp-badge-title">{s.who} has {s.special}</span><span className="tp-badge-sub">Special today</span></span>
                      </button>
                    </li>
                  )
                })}
                {otherAllDay.map((ev) => (
                  <li key={ev.id}>
                    <button type="button" className="tp-badge" onClick={() => onSelect(ev.id)}>
                      <span className="tp-badge-disc"><KindIcon title={ev.title} size={22} /></span>
                      <span><span className="tp-badge-title">{displayTitle(ev.title)}</span><span className="tp-badge-sub">All day</span></span>
                    </button>
                  </li>
                ))}
                {dinner && (
                  <li>
                    <Link to={dinner.href} className="tp-badge">
                      <span className="tp-badge-disc is-dinner"><Utensils size={22} aria-hidden="true" /></span>
                      <span><span className="tp-badge-title">{dinner.title}</span><span className="tp-badge-sub">Dinner · from the meal plan</span></span>
                    </Link>
                  </li>
                )}
              </ul>
              {props.schoolOff && props.onShowSchool && (
                <div className="tp-school-exception">
                  <span>{!otherAllDay.some(e => e.title === props.schoolOff?.reason) && props.schoolOff.reason + ' · '}
                    {props.schoolOff.shown ? 'Showing the usual school day.' : 'School routines and specials are off.'}</span>
                  <button type="button" onClick={() => props.onShowSchool?.(!props.schoolOff?.shown)}>
                    {props.schoolOff.shown ? 'Use break schedule' : 'Show for this day'}
                  </button>
                </div>
              )}
            </section>
          )}

          <section aria-labelledby="tp-next">
            <h2 id="tp-next" className="tp-h2">Coming up</h2>
            {comingUp.length === 0
              ? <p className="tp-quiet">Nothing dated this week.</p>
              : (
                <ul className="tp-next">
                  {comingUp.slice(0, 5).map((c, i) => (
                    <li key={c.id ?? `${c.title}-${i}`}>
                      <span className="tp-next-when">{comingUpWhen(c)}</span>
                      {c.id
                        ? <button type="button" onClick={() => onOpenTask(c.id!)}>{c.pickupConflict && <strong>No school · Check pickup · </strong>}{displayTitle(c.title)}</button>
                        : <span>{c.pickupConflict && <strong>No school · Check pickup · </strong>}{displayTitle(c.title)}</span>}
                    </li>
                  ))}
                </ul>
              )}
            <div className="tp-lists"><TodayListsLine /></div>
          </section>
        </div>

      </div>
    </div>
  )
}
