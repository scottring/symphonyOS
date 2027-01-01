// The days of a weekend or a trip, drawn together (Scott, 2027-01-01). Up to
// three stand side by side; more are a strip of days with one open below.

import { useEffect, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { SIDE_BY_SIDE, type StretchDay, type StretchView } from '@/lib/today/stretch'
import { Card } from './LiveCards'

const LOOSE = 4
const weekday = (d: Date, form: 'long' | 'short' = 'long') => d.toLocaleDateString('en-US', { weekday: form })
const dateWords = (d: Date) => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function Day({ d, onSelect, onOpenDay, locked }: { d: StretchDay; onSelect: (id: string, ymd: string) => void; onOpenDay: (date: Date) => void; locked: boolean }) {
  const open = (id: string) => onSelect(id, d.ymd)
  // What the draft touched is never behind "more".
  const loose = [...d.day.loose].sort((a, b) => Number(!!b.tag) - Number(!!a.tag)).filter((l, i) => l.tag || (!l.done && i < LOOSE))
  const more = d.day.loose.filter((l) => !l.done).length - loose.filter((l) => !l.done).length
  const rest = [d.earlier && `${count(d.earlier, 'thing')} before evening`, more > 0 && `${count(more, 'more to-do')}`, d.routines && count(d.routines, 'routine')].filter(Boolean)
  return <section className="ls-day" data-ymd={d.ymd} aria-label={`${weekday(d.date)}, ${dateWords(d.date)}`}>
    <header><h2>{weekday(d.date)}</h2><p>{dateWords(d.date)}</p></header>
    {d.allDay.length > 0 && <ul className="ls-allday" aria-label="All day">{d.allDay.map((a) => <li key={a.id}>{a.title}</li>)}</ul>}
    {d.cards.length === 0 && <p className="ls-free">{loose.length || d.allDay.length ? 'No set times.' : 'Nothing planned. It’s all open.'}</p>}
    <ol className="ls-cards">{d.cards.map((c) => <Card key={c.key} card={c} onSelect={open} />)}</ol>
    {loose.length > 0 && <div className="ls-loose"><h3>Any time</h3><ul>{loose.map((l) => <li key={l.key} className={`${l.tag ? 'is-changed' : ''}${l.done ? ' is-done' : ''}`}>
      {l.itemId ? <button type="button" onClick={() => open(l.itemId!)}>{l.title}</button> : <span>{l.title}</span>}
      {l.tag && <span className="ld-tag">{l.tag}</span>}
    </li>)}</ul></div>}
    {d.dinner && <p className="ls-dinner"><b>Dinner</b> {d.dinner}</p>}
    <button type="button" className="ls-whole" disabled={locked} onClick={() => onOpenDay(d.date)}>
      <span>{rest.length ? `Also ${rest.join(', ')}` : 'Open this day'}</span><ChevronRight size={18} aria-hidden="true" />
    </button>
  </section>
}

function Tile({ d, open, onOpen }: { d: StretchDay; open: boolean; onOpen: () => void }) {
  const names = [...d.allDay.map((a) => a.title), ...d.cards.map((c) => c.title), ...d.day.loose.filter((l) => l.tag).map((l) => l.title)]
  return <li><button type="button" aria-pressed={open} className={d.changed ? 'is-changed' : ''} onClick={onOpen}>
    <span className="ls-when"><b>{weekday(d.date, 'short')}</b> {d.date.getDate()}</span>
    <span className="ls-what">{names.length ? <>{names.slice(0, 2).map((n, i) => <span key={i}>{n}</span>)}{names.length > 2 && <span>and {names.length - 2} more</span>}</> : <span>Open</span>}</span>
    {d.changed && <span className="ld-tag">Changed</span>}
  </button></li>
}

export function StretchDays({ view, hot, draft, onSelect, onOpenDay }: {
  view: StretchView
  /** The day this draft just changed. */
  hot?: string
  draft?: string
  onSelect: (id: string, ymd: string) => void
  onOpenDay: (date: Date) => void
}) {
  const [picked, setPicked] = useState<{ draft?: string; ymd: string }>()
  const days = view.days
  // On a phone the open day is below the list: a tap brings it up.
  const below = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = below.current
    if (!picked || !el?.scrollIntoView) return
    const box = el.closest('.ld-day')?.getBoundingClientRect()
    if (!box || el.getBoundingClientRect().top < box.bottom - 160) return
    el.scrollIntoView({ block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [picked])
  if (days.length <= SIDE_BY_SIDE) return <div className="ls-side" style={{ ['--n' as string]: days.length }}>
    {days.map((d) => <Day key={d.ymd} d={d} locked={!!draft} onSelect={onSelect} onOpenDay={onOpenDay} />)}
  </div>
  // A new draft opens the day it changed; after that, the day they pick.
  const want = picked && (picked.draft === draft || !hot) ? picked.ymd : hot
  const shown = days.find((d) => d.ymd === want) ?? days[0]
  return <div className="ls-long">
    <ol className="ls-strip" aria-label="Days">{days.map((d) => <Tile key={d.ymd} d={d} open={d === shown} onOpen={() => setPicked({ draft, ymd: d.ymd })} />)}</ol>
    <div ref={below}><Day key={shown.ymd} d={shown} locked={!!draft} onSelect={onSelect} onOpenDay={onOpenDay} /></div>
  </div>
}

/** What changed most recently, by comparing two drawings of the same days:
 *  where something arrived or was altered, else where something left. */
export function hotDay(now: StretchView, was: StretchView): string | undefined {
  const words = (d?: StretchDay) => new Set(d ? [...d.day.rows.flatMap((r) => (r.kind === 'card' ? [`${r.key}|${r.start.getTime()}|${r.end.getTime()}|${r.done}`] : [])), ...d.day.loose.map((l) => `${l.key}|${l.done}`)] : [])
  const both = now.days.map((d, i) => ({ ymd: d.ymd, a: words(d), b: words(was.days[i]) }))
  return (both.find(({ a, b }) => [...a].some((w) => !b.has(w))) ?? both.find(({ a, b }) => [...b].some((w) => !a.has(w))))?.ymd
}

/** Day, Weekend or longer: which days the conversation is about. */
export function RangeSwitch({ mode, from, to, locked, onDay, onWeekend, onLonger, onDates }: {
  mode: 'day' | 'weekend' | 'longer'; from?: string; to?: string; locked: boolean
  onDay: () => void; onWeekend: () => void; onLonger: () => void; onDates: (from: string, to: string) => void
}) {
  const choices = [['day', 'Day', onDay], ['weekend', 'Weekend', onWeekend], ['longer', 'Longer', onLonger]] as const
  return <div className="ls-range">
    <div role="group" aria-label="What to plan">{choices.map(([k, word, go]) => <button key={k} type="button" aria-pressed={mode === k} disabled={locked && mode !== k} onClick={() => mode !== k && go()}>{word}</button>)}</div>
    {mode === 'longer' && from && to && <div className="ls-dates">
      <label>From <input key={`f${from}`} type="date" defaultValue={from} disabled={locked} onChange={(e) => onDates(e.target.value, to)} /></label>
      <label>to <input key={`t${to}`} type="date" defaultValue={to} disabled={locked} onChange={(e) => onDates(from, e.target.value)} /></label>
    </div>}
    {locked && <p>Save or start over to look at other days.</p>}
  </div>
}
