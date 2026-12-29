import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, Ellipsis, List, Utensils, type LucideIcon } from 'lucide-react'
import { isMeal, planTime, type KitchenDay } from '@/lib/wall/activity/kitchenDay'
import { kitchenFocus, minuteOfDay, parts } from '@/lib/wall/activity/kitchenFocus'
import type { OverviewCalendar } from '@/lib/wall/activity/overview'
import { HouseAlerts } from '../town/TownHome'
import type { KioskHomeV1Props } from './kioskHomeTypes'
import './kitchenFocus.css'

interface Props {
  now: Date
  plan?: KitchenDay | null
  calendar: OverviewCalendar
  dinner?: string
  weather: { icon: LucideIcon; condition: string; temp: number } | null
  alerts: KioskHomeV1Props['homeAlerts']
  onMore: () => void
  onTasks: () => void
  onTomorrow: (() => void) | null
  onDinner: () => void
}

function Reminder({ text, storageKey }: { text: string; storageKey: string }) {
  const [done, setDone] = useState(() => {
    try { return sessionStorage.getItem(storageKey) === '1' } catch { return false }
  })
  return <button className="kf-check" aria-pressed={done} onClick={() => {
    setDone(!done)
    try { sessionStorage.setItem(storageKey, done ? '0' : '1') } catch { /* In memory only */ }
  }}><span>{done && <Check />}</span>{text}</button>
}

export function KitchenFocus({ now, plan, calendar, dinner, weather, alerts, onMore, onTasks, onTomorrow, onDinner }: Props) {
  const [full, setFull] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const m = kitchenFocus(plan, calendar, now, dinner)
  const visible = m.remaining.slice(0, 3)
  const first = m.timeline.findIndex(x => !x.past)
  useEffect(() => {
    if (!full) return
    const active = list.current?.querySelector<HTMLElement>('[aria-current]')
    if (active && list.current) list.current.scrollTop = active.offsetTop
    let timer: number
    const reset = () => { window.clearTimeout(timer); timer = window.setTimeout(() => setFull(false), 90000) }
    reset()
    window.addEventListener('pointerdown', reset)
    return () => { window.clearTimeout(timer); window.removeEventListener('pointerdown', reset) }
  }, [full])
  const reminderKey = ['kitchen-check', plan?.date, plan?.revision, m.when].join(':')
  const compact = m.headline.length > 17 || (m.detail?.length ?? 0) > 60
  return <div className="kf">
    <main className={'kf-scene' + (full ? ' kf-full' : '')}>
      <div className="kf-header">
        <div><div className="kf-clock">{planTime(minuteOfDay(now))}<small>{now.getHours() < 12 ? 'AM' : 'PM'}</small></div>
          {now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        {weather && <div className="kf-weather" title={weather.condition}><weather.icon aria-hidden="true" />{Math.round(weather.temp)}°</div>}
      </div>
      {alerts && <HouseAlerts alerts={alerts} />}
      {full ? <div className="kf-list" ref={list} aria-label="Full day">
        {calendar.allDay.map(x => <div key={x.key}><span>All day</span>{x.title}</div>)}
        {m.timeline.map((x, i) => <div key={i} aria-current={i === first ? 'time' : undefined} className={x.past ? 'kf-past' : ''}>
          <span>{x.label}</span><div>{x.title}{x.sub && <small>{x.sub}</small>}{x.reminder && <small>{x.reminder}</small>}</div>
        </div>)}
        {m.tonight && <div><span>Tonight</span>{m.tonight.title}</div>}
      </div> : <div className={'kf-focus' + (compact ? ' kf-compact' : '')}>
        <div className="kf-label">{m.label}</div>
        <h1 className={m.headline.length > 62 ? 'kf-long' : ''}>{m.headline}</h1>
        {m.detail && <div className="kf-detail">{m.detail}</div>}
        {m.reminder ? <Reminder key={reminderKey} text={m.reminder} storageKey={reminderKey} /> :
          m.after && <div className="kf-next">
            <div className="kf-label">{isMeal(m.after) ? 'Next' : 'Next  ·  ' + planTime(m.after.time)}</div>
            {isMeal(m.after) ? 'Dinner' : parts(m.after).title}
          </div>}
      </div>}
      <nav aria-label="Kitchen">
        <button onClick={() => setFull(!full)}>{full ? <><ArrowLeft /> Back</> : <><List /> Full day</>}</button>
        {full && <button onClick={onTasks}>Family to-dos</button>}
        {full && onTomorrow && <button onClick={onTomorrow}>Tomorrow</button>}
        <button aria-label="More" onClick={onMore}><Ellipsis /></button>
      </nav>
    </main>
    <aside aria-label="Family calendar" className={visible.length > 2 ? 'kf-busy' : ''}>
      <h2>Today</h2>
      <div className="kf-events">
        {visible.map((x, i) => <button key={i} onClick={() => setFull(true)}>
          <span>{x.label}</span><b>{x.title}</b>{x.sub && <small>{x.sub}</small>}
        </button>)}
        {!visible.length && <p>{calendar.allDay[0]?.title || 'No upcoming events'}</p>}
      </div>
      {m.remaining.length > visible.length && <button className="kf-extra" onClick={() => setFull(true)}>+ {m.remaining.length - visible.length} more</button>}
      {m.tonight && <button className="kf-meal" onClick={dinner ? onDinner : () => setFull(true)}>
        <span><Utensils aria-hidden="true" />Tonight</span><b>{m.tonight.title}</b>{m.tonight.sub && <small>{m.tonight.sub}</small>}
      </button>}
    </aside>
  </div>
}
