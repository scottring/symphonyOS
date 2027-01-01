// The day as a timeline that redraws while you talk (Scott, 2027-01-01, from
// the approved mockup): your lane, the kid's lane beside it, one clock and
// one sky. Cards glide when the draft moves them; an hour that went well
// sends bricks to the tray and the screen time card grows.
// Where things stand is worked out in lib/today/magicTimeline.ts.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Pause, Play } from 'lucide-react'
import type { ChangeOp } from '@/lib/canvas/changeCard'
import type { LiveDay } from '@/lib/today/liveDay'
import type { LiveKidDay } from '@/lib/today/liveKids'
import { kidLanes, kidMinutes, layout, type Placed } from '@/lib/today/magicTimeline'
import { formatTimeLong } from '@/lib/timeUtils'
import { Bricks, brickColor } from './Bricks'
import { KidTray } from './KidTray'
import { Picture } from './LiveCards'
import '@/styles/magic-timeline.css'

/** Hours down the left. */
const GUTTER = 64
/** Narrower than this, one kid at a time and no pictures in the lanes. */
const NARROW = 620
const STEP = 5 * 60_000
const calm = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const at = (d: Date, h: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(h), Math.round((h % 1) * 60))
const SKY = [[5, '#26315f'], [6.75, '#f2c9a4'], [8.5, '#cfe3ea'], [11, '#b4d8ea'], [15.5, '#c6dde4'], [17.5, '#f2b98a'], [18.75, '#a9749a'], [20, '#43457e'], [21.5, '#1e2850']] as const
const DARK = 18.5
const hourOf = (d: Date) => d.getHours() + d.getMinutes() / 60

export interface MagicTimelineProps {
  date: Date
  ymd: string
  today: string
  day: LiveDay
  kids: readonly LiveKidDay[]
  ops: readonly ChangeOp[]
  /** They said it will rain. */
  rain?: boolean
  actionsFor?: (itemId: string | undefined, drafted: boolean) => ReactNode
  onSelect: (id: string) => void
  /** The first card a new draft changed, to bring into view. */
  onHot?: (el: HTMLElement | null) => void
  onSay?: (words: string) => void
  busy?: boolean
}

export function MagicTimeline({ date, ymd, today, day, kids, ops, rain = false, actionsFor, onSelect, onHot, onSay, busy = false }: MagicTimelineProps) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(860)
  useLayoutEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver !== 'function') return
    const see = () => { if (el.clientWidth > 0) setWidth(el.clientWidth) }
    see()
    const o = new ResizeObserver(see)
    o.observe(el)
    return () => o.disconnect()
  }, [])
  const narrow = width < NARROW

  const all = useMemo(() => kidLanes(kids, ops, ymd), [kids, ops, ymd])
  const [chosen, setChosen] = useState<string | null>(null)
  const main = all.find((l) => l.kid.id === chosen) ?? all[0]
  const lanes = useMemo(() => (narrow && main ? [main] : all), [narrow, main, all])
  const gutter = narrow ? 50 : GUTTER
  const room = width - gutter - (narrow ? 8 : 16)
  const laneW = room / (lanes.length + 1)
  const pictures = !narrow || lanes.length === 0
  const controls = lanes.length === 0
  const line = useMemo(() => layout({ day, lanes, width: room, pictures: pictures && laneW > 250, controls: (c) => (controls && narrow && c.itemId && !c.drafted ? 46 : 0) }), [day, lanes, room, pictures, laneW, controls, narrow])

  const isToday = ymd === today
  const [clock, setClock] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 20_000); return () => clearInterval(t) }, [])

  // Play the day: the clock runs through it and each thing lights up in turn.
  const [playAt, setPlayAt] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const last = line.to.getTime(), first = line.from.getTime()
  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => setPlayAt((p) => Math.min(last, (p ?? first) + (calm() ? 30 * 60_000 : STEP))), calm() ? 900 : 95)
    return () => clearInterval(t)
  }, [playing, first, last])
  if (playing && playAt !== null && playAt >= last) { setPlaying(false); setPlayAt(null) }
  const shown = playAt !== null ? new Date(playAt) : isToday ? clock : null
  const within = shown && shown.getTime() >= first && shown.getTime() <= last
  const mark = useRef<HTMLDivElement>(null)
  useEffect(() => { if (playing) mark.current?.scrollIntoView?.({ block: 'nearest' }) }, [playing, playAt])

  // Opened part-way through the day: start at now, not at breakfast.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current || !isToday || !within) return
    opened.current = true
    if (line.y(shown!) > 260) mark.current?.scrollIntoView?.({ block: 'center' })
  }, [isToday, within, shown, line])

  const [picked, setPicked] = useState<{ kid: string; block: string } | null>(null)

  // Cards glide and grow to their new places instead of jumping.
  const places = useRef<{ key: string; at: Map<string, { top: number; left: number; height: number; words: string }> } | null>(null)
  const key = `${ymd}|${Math.round(width)}|${lanes.map((l) => l.kid.id).join()}`
  const tell = useRef(onHot)
  useEffect(() => { tell.current = onHot })
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const rows = [...el.querySelectorAll<HTMLElement>('.mt-card')]
    const was = places.current
    const now = new Map(rows.map((r) => [r.dataset.key!, { top: r.offsetTop, left: r.offsetLeft, height: r.offsetHeight, words: r.textContent ?? '' }]))
    places.current = { key, at: now }
    tell.current?.(rows.find((r) => /is-(changed|clash)/.test(r.className) && was?.at.get(r.dataset.key!)?.words !== r.textContent) ?? null)
    if (!was || was.key !== key || calm() || typeof el.animate !== 'function') return
    for (const row of rows) {
      const old = was.at.get(row.dataset.key!), to = now.get(row.dataset.key!)!
      if (!old) { row.animate([{ opacity: 0, transform: 'translateY(18px) scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 650, delay: 200, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }); continue }
      if (old.top === to.top && old.left === to.left && old.height === to.height) continue
      row.animate([{ transform: `translate(${old.left - to.left}px, ${old.top - to.top}px)`, height: `${old.height}px` }, { transform: 'none', height: `${to.height}px` }], { duration: 850, easing: 'cubic-bezier(.3,1.25,.5,1)' })
    }
  }, [line, key])

  // New minutes fly from their hour to the tray.
  const earned = main ? kidMinutes(main).minutes : 0
  const had = useRef<{ key: string; n: number; marks: Record<string, number> } | null>(null)
  useLayoutEffect(() => {
    const was = had.current, id = main ? `${main.kid.id}|${ymd}` : ''
    had.current = main ? { key: id, n: earned, marks: main.plan.marks } : null
    if (!main || !was || was.key !== id || earned <= was.n || calm()) return
    const block = Object.entries(main.plan.marks).find(([b, m]) => m > (was.marks[b] ?? 0))?.[0]
    const from = block && box.current?.querySelector<HTMLElement>(`[data-key="kid-${main.kid.id}-${block}"], [data-parts~="${block}"]`)
    const slots = box.current?.querySelectorAll<HTMLElement>('.is-tray i')
    if (!from || !slots || typeof from.animate !== 'function') return
    const a = from.getBoundingClientRect()
    for (let i = was.n / 10; i < earned / 10; i++) {
      const slot = slots[i]
      if (!slot) break
      const b = slot.getBoundingClientRect(), fly = document.createElement('i')
      const x = a.right - 44, y = Math.min(window.innerHeight - 60, Math.max(20, a.top + 16))
      fly.className = 'mt-fly'
      fly.style.cssText = `left:${x}px;top:${y}px;--b:${brickColor(i)}`
      document.body.append(fly)
      const dx = b.left - x, dy = b.top - y, n = i - was.n / 10
      const flight = fly.animate([{ transform: 'none' }, { transform: `translate(${dx / 2}px, ${dy / 2 - 90}px) scale(1.9) rotate(-14deg)`, offset: .5 }, { transform: `translate(${dx}px, ${dy}px)` }], { duration: 850, delay: n * 140, easing: 'ease-in-out', fill: 'both' })
      const land = () => fly.remove()
      flight.onfinish = land; flight.oncancel = land
      slot.animate([{ opacity: 0 }, { opacity: 0, offset: .99 }, { opacity: 1 }], { duration: 850 + n * 140 })
    }
  }, [earned, main, ymd])

  const h = line.height || 1
  // Only the hours on it: a day that ends at six ends at sunset.
  const inDay = SKY.filter(([hour]) => at(date, hour) >= line.from && at(date, hour) <= line.to)
  const colors = inDay.length > 1 ? inDay : SKY.slice(3, 5)
  const sky = colors.map(([hour, c]) => `${c} ${Math.round((line.y(at(date, hour)) / h) * 100)}%`).join(', ')
  const night = (d: Date) => rain || hourOf(d) >= DARK || hourOf(d) < 6

  const inLane = (p: Placed, l: number) => p.lane <= l && l < p.lane + p.span
  const markOf = (kidId: string, blockId: string) => lanes.find((l) => l.kid.id === kidId)?.plan.marks[blockId]
  /** Tapped, an hour asks how it went: of the kid already in the tray when it is theirs too. */
  const ask = (p: Placed) => {
    const earning = p.parts.filter((x) => x.block.earns), part = earning.find((x) => x.kidId === main?.kid.id) ?? earning[0]
    if (!part || !(ymd < today || (isToday && p.card.start <= clock))) return undefined
    return () => { setChosen(part.kidId); setPicked({ kid: part.kidId, block: part.block.id }) }
  }
  const lit = (p: Placed) => !!within && p.card.start <= shown! && shown! < p.card.end
  const said = playAt !== null && shown ? [formatTimeLong(shown), ...[0, ...lanes.map((_, i) => i + 1)].flatMap((l) => {
    const c = line.cards.filter((p) => lit(p) && inLane(p, l)).at(-1)?.card
    return c ? [`${l === 0 ? 'You' : lanes[l - 1].kid.name}: ${c.title}`] : []
  })].join(' · ') : null

  // The box stays while the day loads: it is what gets measured.
  if (!line.cards.length) return <div className="mt" ref={box} />
  return <div className={`mt${narrow ? ' is-narrow' : ''}`} ref={box} style={{ ['--gutter' as string]: `${gutter}px`, ['--lanes' as string]: lanes.length + 1 }}>
    <div className="mt-top">
      <button type="button" aria-pressed={playing} onClick={() => { if (playing) setPlaying(false); else { if (playAt === null) setPlayAt(first); setPlaying(true) } }}>{playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}{playing ? 'Pause' : playAt !== null ? 'Keep going' : 'Play the day'}</button>
      {playAt !== null && !playing && <button type="button" onClick={() => setPlayAt(null)}>{isToday ? 'Back to now' : 'Stop'}</button>}
      {all.length > 1 && <span role="group" aria-label="Whose day">{all.map((l) => <button key={l.kid.id} type="button" aria-pressed={l.kid.id === main.kid.id} onClick={() => { setChosen(l.kid.id); setPicked(null) }}>{l.kid.name}</button>)}</span>}
      {said && <p>{said}</p>}
    </div>
    <div className={`mt-sky${rain ? ' is-rain' : ''}`} style={{ backgroundImage: `linear-gradient(${sky})` }}>
      {rain && <div className="mt-rain" aria-hidden="true">{Array.from({ length: 32 }, (_, i) => <u key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `-${((i * .173) % 1.1).toFixed(2)}s` }} />)}</div>}
      {lanes.length > 0 && <div className={`mt-heads${night(line.from) ? ' is-night' : ''}`}><h2>You</h2>{lanes.map((l) => <h2 key={l.kid.id} aria-label={`${l.kid.name}’s day`}>{l.kid.name}</h2>)}</div>}
      <div className="mt-line" style={{ height: h }}>
        {line.times.filter((t) => !within || Math.abs(line.y(shown!) - t.top - 8) > 21).map((t) => <time key={t.at.getTime()} aria-hidden="true" className={night(t.at) ? 'is-night' : undefined} style={{ top: t.top }}>{formatTimeLong(t.at).replace(/ [AP]M$/, '')}<small>{t.at.getHours() < 12 ? 'AM' : 'PM'}</small></time>)}
        {line.open.map((o) => <p key={o.key} className={`mt-open${night(o.start) ? ' is-night' : ''}`} style={{ top: o.top, height: o.height }}>Open from {formatTimeLong(o.start)} to {formatTimeLong(o.end)}</p>)}
        <ol>{line.cards.map((p) => <TimelineCard key={p.card.key} placed={p} lit={lit(p)} past={!!shown && p.card.end <= shown}
          owner={p.lane > 0 ? p.parts.map((x) => x.name).join(' and ') : undefined} marks={p.parts.filter((x) => x.block.earns).map((x) => ({ name: x.name, mark: markOf(x.kidId, x.block.id) }))}
          pictures={(pictures && laneW > 250) || p.span > 1}
          actions={controls ? actionsFor?.(p.card.itemId, p.card.drafted) : undefined}
          onOpen={p.card.itemId ? () => onSelect(p.card.itemId!) : ask(p)} />)}</ol>
        {within && <div ref={mark} className={`mt-now${playAt !== null ? ' is-play' : ''}`} style={{ top: line.y(shown!) }} aria-hidden="true"><span>{formatTimeLong(shown!).replace(/ [AP]M$/, '')}</span></div>}
      </div>
    </div>
    {main && <KidTray key={main.kid.id} lane={main} now={clock} today={today} picked={picked?.kid === main.kid.id ? picked.block : null} onPick={(b) => setPicked(b ? { kid: main.kid.id, block: b } : null)} onSay={onSay} busy={busy} quiet={narrow && ops.length > 0 && !picked} />}
  </div>
}

function TimelineCard({ placed: p, lit, past, owner, marks, pictures, actions, onOpen }: {
  placed: Placed; lit: boolean; past: boolean; owner?: string; marks: { name: string; mark?: number }[]; pictures: boolean; actions?: ReactNode; onOpen?: () => void
}) {
  const { card } = p
  const words = <>
    <span className="ld-title">{card.title}</span>
    {card.detail && <span className="ld-detail">{card.detail}</span>}
    {card.tag && <span className="ld-tag">{card.tag}</span>}
  </>
  const cls = ['mt-card', p.span > 1 ? 'is-both' : '', p.height > 170 ? 'is-tall' : '', p.lane > 0 ? 'is-kid' : '', p.screen ? 'is-screen' : '', card.small ? 'is-small' : '', card.tone ? `is-${card.tone}` : '', card.done ? 'is-done' : '', lit ? 'is-now' : '', past ? 'is-past' : ''].filter(Boolean).join(' ')
  return <li data-key={card.key} data-parts={p.parts.map((x) => x.block.id).join(' ')} className={cls} style={{ top: p.top, height: p.height, ['--lane' as string]: p.lane, ['--span' as string]: p.span }}>
    {pictures && !card.small && <Picture room={card.room} />}
    <div className="mt-words">
      <span className="sr-only">{formatTimeLong(card.start)}{owner ? `, ${owner}` : ''}</span>
      {onOpen ? <button type="button" className="ld-open" onClick={onOpen}>{words}</button> : words}
      {actions}
    </div>
    {marks.map((m, n) => <span key={m.name} className="mt-mark">{marks.length > 1 && <small>{m.name}</small>}<Bricks of={2} filled={(m.mark ?? 0) / 10} from={card.start.getHours() + n * 2} className={m.mark === 0 ? 'is-hard' : ''} /></span>)}
    {p.screen && p.screen.minutes > 0 && <Bricks of={p.screen.minutes / 10} filled={p.screen.minutes / 10} className="is-stack" />}
    {p.tail > 12 && <span className="mt-tail" style={{ height: p.tail }} aria-hidden="true" />}
  </li>
}
