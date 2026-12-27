import { createElement, useMemo, type ReactNode } from 'react'
import { Utensils } from 'lucide-react'
import type { JournalDay, JournalEntry } from '@/lib/week/journalDays'
import type { Task } from '@/types/task'
import type { FamilyMember } from '@/types/family'
import type { DayForecast } from '@/hooks/useWeather'
import { displayTitle } from '@/lib/today/displayTitle'
import { localYmd } from '@/lib/cadence/config'
import { weatherCondition, weatherIcon } from '@/lib/weatherIcon'
import { KindIcon } from '@/components/schedule/KindIcon'
import { TaskCheckbox } from '@/components/schedule/TaskCheckbox'
import { arcPath, pointAt } from './sunPath'
import { PictureSky } from './PictureSky'
import { Person } from './TodayPicture'

/**
 * The week as a picture (Scott, 2026-12-04: "overhaul the week … commensurate
 * with the today page"). The same sky as Today; across it, the week's days
 * as stops on one arc — today lit, the days gone faded, each with how much it
 * holds. On the paper below, a card per day with what's on it (time, what it
 * is, whose), then the week's own list. Tick done and tap to open, as on
 * Today; every other change goes through Claude.
 */

export interface WeekPictureProps {
  planner?: ReactNode
  weekStart: Date
  days: JournalDay[]
  /** The week's list: tasks for the week with no day of their own. */
  weekList: Task[]
  isCurrent: boolean
  now: Date
  forecast: Record<string, DayForecast>
  members: FamilyMember[]
  inboxCount?: number
  onPrev: () => void
  onNext: () => void
  onThisWeek: () => void
  onSelect: (id: string) => void
  onToggleEntry: (entry: JournalEntry, day: JournalDay) => void
  onToggleTask: (task: Task) => void
}

const shortTime = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/:00(?=\s?[AP]M)/, '').replace(/\s?([AP])M$/, (_, x: string) => x.toLowerCase() + 'm')

/** What a day holds that the week shows: its things, routines only when they're on the week. */
export function shownEntries(day: JournalDay): JournalEntry[] {
  return day.entries.filter((e) => e.kind !== 'routine' || e.onWeek)
}

/** The week in one sentence: how much, the busiest day, the list. */
export function weekSentence(days: JournalDay[], listCount: number, todayKey: string | null): string {
  const counts = days.map((d) => ({ d, n: shownEntries(d).filter((e) => !e.completed).length }))
  const total = counts.reduce((sum, c) => sum + c.n, 0)
  const parts: string[] = []
  if (total === 0) parts.push('No entries on these days')
  else {
    parts.push(`${total} ${total === 1 ? 'thing' : 'things'} on the days`)
    const busiest = counts.reduce((a, b) => (b.n > a.n ? b : a))
    if (busiest.n >= 3) {
      const name = busiest.d.key === todayKey ? 'Today' : busiest.d.date.toLocaleDateString('en-US', { weekday: 'long' })
      parts.push(`${name} is the busiest, with ${busiest.n}`)
    }
  }
  const sentence = parts.join('; ') + '.'
  return listCount > 0 ? `${sentence} ${listCount} more on the week's list.` : sentence
}

export function WeekPicture(props: WeekPictureProps) {
  const { weekStart, days, weekList, isCurrent, now, forecast, members, inboxCount, onPrev, onNext, onThisWeek, onSelect, onToggleEntry, onToggleTask } = props
  const todayKey = localYmd(now)
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])
  const peopleOf = (ids?: string[]) => (ids ?? []).map((id) => memberById.get(id)).filter((m): m is FamilyMember => !!m)
  const last = days.at(-1)?.date ?? weekStart
  const span = `${weekStart.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – ${last.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
  const openList = weekList.filter((t) => !t.completed)
  const goTo = (key: string) => document.getElementById(`wp-day-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })

  return (
    <div className="tp-page wp-page" data-testid="week-picture">
      <PictureSky page="week" label={`Week of ${span}`} inboxCount={inboxCount}
        eyebrow={<>{isCurrent ? 'This week' : 'Week'} · {span}</>}
        title={<>Week of {weekStart.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}</>}
        sentence={weekSentence(days, openList.length, days.some((d) => d.key === todayKey) ? todayKey : null)}
        step={{ prevLabel: 'Previous week', nextLabel: 'Next week', onPrev, onNext, back: isCurrent ? undefined : { label: 'This week', onBack: onThisWeek } }}>
        {days.length > 0 && (
          <div className="tp-path wp-arc" aria-hidden="true">
            <svg viewBox="0 0 1000 300" preserveAspectRatio="none" className="tp-path-svg">
              <path d={arcPath(1000, 300)} className="tp-path-line" vectorEffect="non-scaling-stroke" />
            </svg>
            {days.map((d, i) => {
              const p = pointAt((i + 0.5) / days.length)
              const n = shownEntries(d).filter((e) => !e.completed).length
              const isToday = d.key === todayKey
              const past = d.key < todayKey
              return (
                <button key={d.key} type="button" tabIndex={-1} onClick={() => goTo(d.key)}
                  className={`wp-daynode${isToday ? ' is-today' : ''}${past ? ' is-past' : ''}`}
                  style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>
                  <span className="wp-daydisc">
                    <small>{d.date.toLocaleDateString('en-US', { weekday: 'short' })}</small>
                    <b>{d.date.getDate()}</b>
                  </span>
                  <span className="tp-node-label">{isToday ? 'today' : n === 0 ? '—' : `${n} ${n === 1 ? 'thing' : 'things'}`}</span>
                </button>
              )
            })}
          </div>
        )}
      </PictureSky>

      <div className="tp-sheet">
        {props.planner}
        <section aria-labelledby="wp-days">
          <h2 id="wp-days" className="tp-h2">The days</h2>
          <ol className="wp-days">
            {days.map((d) => {
              const entries = shownEntries(d)
              const isToday = d.key === todayKey
              const weather = forecast[d.key]
              return (
                <li key={d.key} id={`wp-day-${d.key}`} className={`wp-day${isToday ? ' is-today' : ''}${d.key < todayKey ? ' is-past' : ''}`}
                  aria-label={d.date.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })}>
                  <div className="wp-day-head">
                    <span className="wp-day-name">{isToday ? 'Today' : d.date.toLocaleDateString('en-US', { weekday: 'long' })}</span>
                    <span className="wp-day-date">{d.date.getDate()}</span>
                    {weather && (
                      <span className="wp-day-weather" title={`${weatherCondition(weather.code)}, high ${weather.high}°, low ${weather.low}°`}>
                        {createElement(weatherIcon(weather.code), { size: 14, strokeWidth: 1.6, 'aria-hidden': true })}{weather.high}°
                      </span>
                    )}
                  </div>
                  {d.notes.length > 0 && (
                    <ul className="wp-notes">
                      {d.notes.map((ev) => (
                        <li key={ev.id}><button type="button" onClick={() => onSelect(`event-${ev.id}`)}>{displayTitle(ev.title)}</button></li>
                      ))}
                    </ul>
                  )}
                  {entries.length === 0
                    ? <p className="wp-free">No entries shown</p>
                    : (
                      <ul className="wp-entries">
                        {entries.map((e) => {
                          const title = displayTitle(e.title)
                          const people = peopleOf(e.people)
                          const canTick = e.kind !== 'event'
                          return (
                            <li key={e.id} className={`wp-entry is-${e.kind}${e.completed ? ' is-done' : ''}`}>
                              <button type="button" className="wp-entry-open" onClick={() => onSelect(e.id)}
                                aria-label={`${title}${e.time ? `, ${shortTime(e.time)}` : ''}${e.completed ? ', done' : ''}`}>
                                <span className="wp-entry-icon"><KindIcon title={e.title} size={16} /></span>
                                <span className="wp-entry-text">
                                  {e.time && <span className="wp-entry-time">{shortTime(e.time)}</span>}
                                  <span className="wp-entry-title">{title}</span>
                                  {people.length > 0 && <span className="wp-entry-who">{people.map((m) => m.name.split(' ')[0]).join(' & ')}</span>}
                                </span>
                              </button>
                              {canTick && (
                                <TaskCheckbox shape="circle" completed={e.completed} onToggleComplete={() => onToggleEntry(e, d)} onToggleWaiting={() => {}}
                                  label={e.completed ? `Mark ${title} not done` : `Mark ${title} done`} />
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  {d.dinners.map((dn) => (
                    <button key={dn.event.id} type="button" className="wp-dinner" onClick={() => onSelect(`event-${dn.event.id}`)}>
                      <Utensils size={14} aria-hidden="true" /><span>{dn.label}</span>
                    </button>
                  ))}
                </li>
              )
            })}
          </ol>
        </section>

        <section aria-labelledby="wp-list" className="wp-list">
          <h2 id="wp-list" className="tp-h2">This week's list</h2>
          {weekList.length === 0
            ? <p className="tp-quiet">Nothing waiting for a day.</p>
            : (
              <ul className="tp-todo wp-todo">
                {weekList.map((t) => {
                  const title = displayTitle(t.title)
                  const people = peopleOf(t.assignedToAll?.length ? t.assignedToAll : t.assignedTo ? [t.assignedTo] : [])
                  return (
                    <li key={t.id} className={t.completed ? 'is-done' : ''}>
                      <TaskCheckbox shape="circle" completed={t.completed} onToggleComplete={() => onToggleTask(t)} onToggleWaiting={() => {}}
                        label={t.completed ? `Mark ${title} not done` : `Mark ${title} done`} />
                      <button type="button" className="tp-todo-open" onClick={() => onSelect(`task-${t.id}`)}>
                        <span className="tp-todo-title">{title}</span>
                        {people.length > 0 && <span className="tp-todo-sub">{people.map((m) => <Person key={m.id} member={m} />)}</span>}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
        </section>

      </div>
    </div>
  )
}
