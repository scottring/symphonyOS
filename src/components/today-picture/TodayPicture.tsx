import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Palette, Dumbbell, Music, BookOpen, Utensils, Star, Menu, Inbox } from 'lucide-react'
import { writeTodayLook } from '@/lib/today/todayLook'
import type { TimelineItem } from '@/types/timeline'
import type { FamilyMember, FamilyMemberColor } from '@/types/family'
import { FAMILY_COLORS } from '@/types/family'
import type { ForwardItem } from '@/lib/today/forwardLook'
import { agendaEntries } from '@/lib/today/agenda'
import { displayTitle } from '@/lib/today/displayTitle'
import { sayClock } from '@/lib/today/daySentence'
import { formatTimeLong } from '@/lib/timeUtils'
import { backgroundArt } from '@/components/place/panoramas'
import { useSceneryPreferences } from '@/hooks/useSceneryPreferences'
import { useTravelTime } from '@/hooks/useTravelTime'
import { travelKey, useTravelChoice } from '@/lib/travelChoice'
import { KindIcon } from '@/components/schedule/KindIcon'
import { TaskCheckbox } from '@/components/schedule/TaskCheckbox'
import { WeatherChip } from '@/components/schedule/WeatherChip'
import { TodayListsLine } from '@/components/schedule/TodayListsLine'
import { comingUpWhen } from '@/components/schedule/TodayComingUp'
import { overlapsOf } from '@/components/schedule/TodayAgenda'
import { arcPath, dayFraction, placeStops, pointAt } from './sunPath'
import '@/styles/today-picture.css'

/**
 * Today as a picture (Scott approved 2026-12-04, mockup
 * BgVT67cSgVj5yNyr8A9RPc). Symphony's screens are for seeing; changes go
 * through Claude. The sky and the chosen print fill the top, the day's timed
 * things sit as stops along the sun's path, and each stop carries what you
 * need to do it: who, how long, how far, what it overlaps. Below: what's to
 * do (tick only), the kids' specials and dinner, what's coming.
 *
 * Input kept on purpose: tick a task or routine done, tap a row for its
 * details. Nothing else edits from here.
 */

export interface PictureSpecial { eventId: string; who: string; special: string }

export interface TodayPictureProps {
  viewedDate: Date
  isToday: boolean
  now: Date
  /** The day in one sentence (daySentence.ts). */
  sentence: ReactNode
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
  onSelect: (id: string) => void
  onToggleDone: (item: TimelineItem) => void
  onOpenTask: (id: string) => void
  onDateChange: (date: Date) => void
  /** Unprocessed captures waiting in the Inbox; the sky bar's Inbox button shows it. */
  inboxCount?: number
}

function shiftDay(d: Date, by: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + by)
}

function Person({ member }: { member: FamilyMember }) {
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

const KIND_TINT: Record<string, string> = { event: 'is-event', task: 'is-task', routine: 'is-routine', 'routine-collection': 'is-routine' }

function StopCard({ item, start, end, hasEnd, people, overlap, past, onSelect, onToggleDone }: {
  item: TimelineItem; start: Date; end: Date; hasEnd: boolean; people: FamilyMember[]
  overlap?: { minutes: number; with: string }; past: boolean
  onSelect: (id: string) => void; onToggleDone: (item: TimelineItem) => void
}) {
  const isEvent = item.type === 'event'
  const [travelChoice] = useTravelChoice(travelKey(item))
  const travel = useTravelTime(item, { enabled: isEvent && !item.completed && !past, mode: travelChoice })
  const title = displayTitle(item.title)
  const done = item.completed || !!item.skipped
  const canTick = item.type === 'task' || item.type === 'routine'
  return (
    <li className={`tp-stop ${KIND_TINT[item.type] ?? 'is-task'}${overlap ? ' has-overlap' : ''}${done ? ' is-done' : ''}${past ? ' is-past' : ''}`}>
      <button type="button" className="tp-stop-open" onClick={() => onSelect(item.id)}
        aria-label={`${title}, ${formatTimeLong(start)}${hasEnd ? ` to ${formatTimeLong(end)}` : ''}${done ? ', done' : ''}`}>
        <span className="tp-stop-time">{formatTimeLong(start)}{hasEnd ? ` – ${formatTimeLong(end)}` : ''}</span>
        <span className="tp-stop-title">{title}</span>
        {item.subtitle && <span className="tp-stop-line">{item.subtitle}</span>}
        {item.location && <span className="tp-stop-line">{item.location}</span>}
        {travel && <span className="tp-stop-line">{travel}</span>}
        {hasEnd && !item.location && !travel && <span className="tp-stop-line">Until {sayClock(end)}</span>}
        {overlap && <span className="tp-stop-warn">Overlaps {overlap.with} by {overlap.minutes} min</span>}
      </button>
      <span className="tp-stop-foot">
        {people.map((m) => <Person key={m.id} member={m} />)}
        {canTick && (
          <span className="tp-stop-check">
            <TaskCheckbox shape="circle" completed={item.completed} onToggleComplete={() => onToggleDone(item)} onToggleWaiting={() => {}}
              label={item.completed ? `Mark ${title} not done` : `Mark ${title} done`} />
          </span>
        )}
      </span>
    </li>
  )
}

export function TodayPicture(props: TodayPictureProps) {
  const { viewedDate, isToday, now, sentence, specials, otherAllDay, dinner, dayItems, todo, comingUp, loading, peopleOf, onSelect, onToggleDone, onOpenTask, onDateChange, inboxCount = 0 } = props
  const { showScenery, sceneryBackground } = useSceneryPreferences()
  const art = backgroundArt(sceneryBackground)

  const entries = useMemo(() => agendaEntries(dayItems).sort((a, b) => a.start.getTime() - b.start.getTime()), [dayItems])
  const overlaps = useMemo(() => overlapsOf(entries), [entries])
  const stops = useMemo(() => placeStops(entries.map((e) => ({ item: e, at: e.start }))), [entries])
  const nowPoint = isToday ? pointAt(dayFraction(now)) : null

  const weekday = viewedDate.toLocaleDateString('en-US', { weekday: 'long' })
  const dateWords = viewedDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
  const hasHomeRow = specials.length > 0 || otherAllDay.length > 0 || !!dinner

  return (
    <div className="tp-page" data-testid="today-picture">
      <section className="tp-sky" aria-label={`${weekday} ${dateWords}`}>
        {showScenery && <img className="tp-print" src={art.headingSrc ?? art.src} alt="" aria-hidden="true" draggable={false} />}
        <div className="tp-sky-bar">
          <nav className="tp-pill" aria-label="Pages">
            <Link to="/today" className="is-on" aria-current="page">Today</Link>
            <Link to="/week">Week</Link>
          </nav>
          <div className="tp-arrows">
            {/* The Inbox in plain sight (Scott, 2026-12-04), with what's waiting in it. */}
            <Link to="/inbox" className="tp-round tp-inbox"
              aria-label={`Inbox${inboxCount ? `, ${inboxCount} ${inboxCount === 1 ? 'item' : 'items'}` : ''}`}>
              <Inbox size={18} aria-hidden="true" /><span>Inbox</span>
              {inboxCount > 0 && <span className="tp-count">{inboxCount}</span>}
            </Link>
            <details className="tp-menu">
              <summary className="tp-round" aria-label="More pages"><Menu size={18} aria-hidden="true" /></summary>
              <div className="tp-menu-list">
                <Link to="/month">Month</Link>
                <Link to="/season">Season</Link>
                <Link to="/year">Year</Link>
                <Link to="/routines">Routines</Link>
                <Link to="/settings">Settings</Link>
                <button type="button" onClick={() => { writeTodayLook('classic'); window.location.reload() }}>Classic Today</button>
              </div>
            </details>
            {!isToday && <button type="button" className="tp-round tp-back" onClick={() => onDateChange(new Date())}>Today</button>}
            <button type="button" className="tp-round" aria-label="Previous day" onClick={() => onDateChange(shiftDay(viewedDate, -1))}><ChevronLeft size={20} aria-hidden="true" /></button>
            <button type="button" className="tp-round" aria-label="Next day" onClick={() => onDateChange(shiftDay(viewedDate, 1))}><ChevronRight size={20} aria-hidden="true" /></button>
          </div>
        </div>
        <div className="tp-head">
          <div className="tp-eyebrow">{isToday ? 'Today' : weekday}{isToday && <> · <WeatherChip now={now} /></>}</div>
          <h1 className="tp-title">{weekday}, {dateWords}</h1>
          {sentence && <p className="tp-sentence">{sentence}</p>}
        </div>
        {stops.length > 0 && (
          <div className="tp-path" aria-hidden="true">
            <svg viewBox="0 0 1000 300" preserveAspectRatio="none" className="tp-path-svg">
              <path d={arcPath(1000, 300)} className="tp-path-line" vectorEffect="non-scaling-stroke" />
            </svg>
            {nowPoint && <span className="tp-now" style={{ left: `${nowPoint.x * 100}%`, top: `${nowPoint.y * 100}%` }}><span>now</span></span>}
            {stops.map(({ item: e, x, y, labelAbove }) => (
              <span key={e.item.id} className={`tp-node ${KIND_TINT[e.item.type] ?? ''}${overlaps.has(e.item.id) ? ' has-overlap' : ''}${e.item.completed ? ' is-done' : ''}`}
                style={{ left: `${x * 100}%`, top: `${y * 100}%` }}>
                <span className="tp-node-disc"><KindIcon title={e.item.title} size={20} /></span>
                <span className={`tp-node-label${labelAbove ? ' is-above' : ''}`}>{e.start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/, '')}</span>
              </span>
            ))}
          </div>
        )}
      </section>

      <div className="tp-sheet">
        <section aria-labelledby="tp-day">
          <h2 id="tp-day" className="tp-h2">The day</h2>
          {loading && entries.length === 0
            ? <p className="tp-quiet">Loading your day…</p>
            : entries.length === 0
              ? <p className="tp-quiet">Nothing with a time {isToday ? 'today' : 'on this day'}.</p>
              : (
                <ol className="tp-stops">
                  {entries.map((e) => (
                    <StopCard key={e.item.id} item={e.item} start={e.start} end={e.end} hasEnd={e.hasEnd}
                      people={peopleOf(e.item)} overlap={overlaps.get(e.item.id)}
                      past={isToday && e.end.getTime() < now.getTime()}
                      onSelect={onSelect} onToggleDone={onToggleDone} />
                  ))}
                </ol>
              )}
        </section>

        <div className="tp-lower">
          <section aria-labelledby="tp-todo">
            <h2 id="tp-todo" className="tp-h2">To do</h2>
            {todo.length === 0
              ? <p className="tp-quiet">{loading ? 'Loading your list…' : 'Nothing on the list.'}</p>
              : (
                <ul className="tp-todo">
                  {todo.map((item) => {
                    const title = displayTitle(item.title)
                    const people = peopleOf(item)
                    return (
                      <li key={item.id} className={item.completed ? 'is-done' : ''}>
                        <TaskCheckbox shape="circle" completed={item.completed} onToggleComplete={() => onToggleDone(item)} onToggleWaiting={() => {}}
                          label={item.completed ? `Mark ${title} not done` : `Mark ${title} done`} />
                        <button type="button" className="tp-todo-open" onClick={() => onSelect(item.id)}>
                          <span className="tp-todo-title">{title}</span>
                          {(people.length > 0 || item.goalLabel) && (
                            <span className="tp-todo-sub">
                              {people.map((m) => m.name.split(' ')[0]).join(' and ')}
                              {people.length > 0 && item.goalLabel ? ' · ' : ''}
                              {item.goalLabel}
                            </span>
                          )}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
          </section>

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
                        ? <button type="button" onClick={() => onOpenTask(c.id!)}>{displayTitle(c.title)}</button>
                        : <span>{displayTitle(c.title)}</span>}
                    </li>
                  ))}
                </ul>
              )}
            <div className="tp-lists"><TodayListsLine /></div>
          </section>
        </div>

        <p className="tp-foot">To change anything, tell Claude.</p>
      </div>
    </div>
  )
}
