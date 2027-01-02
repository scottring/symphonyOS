// One clock and one sky. Goals unfold inside family activities. Cards
// glide when the draft moves them, and an hour that went well
// sends bricks to the tray and the screen time card grows.
// Where things stand is worked out in lib/today/magicTimeline.ts.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Columns2, ListTree, MoonStar, Pause, Play, Sun, Sunrise } from 'lucide-react'
import { DAY_CAP } from '@/lib/kids/kidDay'
import type { ChangeOp } from '@/lib/canvas/changeCard'
import type { LiveDay } from '@/lib/today/liveDay'
import type { LiveKidDay } from '@/lib/today/liveKids'
import { kidLanes, kidMinutes, layout, type Placed } from '@/lib/today/magicTimeline'
import { formatTimeLong } from '@/lib/timeUtils'
import { Bricks, brickColor } from './Bricks'
import { KidTray } from './KidTray'
import { activityIcon } from '@/lib/today/activityIcon'
import '@/styles/magic-timeline.css'

const PERIODS = { Morning: Sunrise, Afternoon: Sun, Evening: MoonStar }
type Part = Placed['parts'][number]
const STEP = 5 * 60_000
const calm = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const at = (d: Date, h: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(h), Math.round((h % 1) * 60))
const SKY = [[5, '#26315f'], [6.75, '#f2c9a4'], [8.5, '#cfe3ea'], [11, '#b4d8ea'], [15.5, '#c6dde4'], [17.5, '#f2b98a'], [18.75, '#a9749a'], [20, '#43457e'], [21.5, '#1e2850']] as const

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
  const narrow = width < 620

  const lanes = useMemo(() => kidLanes(kids, ops, ymd), [kids, ops, ymd])
  const [chosen, setChosen] = useState<{ kid: string; ops: readonly ChangeOp[] } | null>(null)
  // Follow the child's minutes as a new draft arrives. An explicit choice
  // in this draft always wins, including a tap on another child's goal.
  const credited = lanes.filter(({ kid, plan }) => Object.entries(plan.marks).some(([id, m]) => m > (kid.plan?.marks[id] ?? 0)))
  const selected = chosen?.ops === ops || credited.length !== 1 ? chosen?.kid : credited[0].kid.id
  const main = lanes.find((l) => l.kid.id === selected) ?? lanes[0]
  const [byPerson, setByPerson] = useState(false)
  const gutter = narrow ? 66 : 104
  const room = width - gutter - (narrow ? 0 : 16)
  const canCompare = lanes.length > 0 && !narrow && room / (lanes.length + 1) >= 180
  const stacked = !byPerson || !canCompare
  const pictures = stacked || room / (lanes.length + 1) > 270
  const controls = lanes.length === 0
  const [heights, setHeights] = useState<ReadonlyMap<string, number>>(() => new Map())
  const line = useMemo(() => layout({ day, lanes, width: room, pictures, stacked, heights }), [day, lanes, room, pictures, stacked, heights])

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
  const shown = useMemo(() => playAt !== null ? new Date(playAt) : isToday ? clock : null, [playAt, isToday, clock])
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
  const key = `${ymd}|${Math.round(width)}|${stacked}`
  const tell = useRef(onHot)
  useEffect(() => { tell.current = onHot })
  // Measure the contents, never the animated box. Long goals, a new reward,
  // actions wrapping, and fonts finishing loading all reflow the same clock.
  useLayoutEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver !== 'function') return
    const faces = [...el.querySelectorAll<HTMLElement>('.mt-face, .is-stacked .mt-open')]
    const measure = () => {
      const next = new Map(faces.map((face) => [face.closest<HTMLElement>('[data-key]')!.dataset.key!, face.offsetHeight]))
      if ([...next].some(([k, h]) => h && h !== heights.get(k))) setHeights(next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    faces.forEach((face) => observer.observe(face))
    return () => observer.disconnect()
  }, [line, heights])
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const rows = [...el.querySelectorAll<HTMLElement>('.mt-card')]
    const was = places.current
    tell.current?.(rows.find((r) => /is-(changed|clash)/.test(r.className) && was?.at.get(r.dataset.key!)?.words !== r.textContent) ?? null)
    if (rows.some((r) => r.firstElementChild instanceof HTMLElement && r.firstElementChild.offsetHeight && r.firstElementChild.offsetHeight !== heights.get(r.dataset.key!))) return
    const now = new Map(rows.map((r) => [r.dataset.key!, { top: r.offsetTop, left: r.offsetLeft, height: r.offsetHeight, words: r.textContent ?? '' }]))
    places.current = { key, at: now }
    if (!was || was.key !== key || calm() || typeof el.animate !== 'function') return
    for (const row of rows) {
      const old = was.at.get(row.dataset.key!), to = now.get(row.dataset.key!)!
      if (!old) { row.animate([{ opacity: 0, transform: 'translateY(18px) scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 650, delay: 200, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }); continue }
      if (old.words !== to.words) {
        row.querySelector('.mt-face')?.animate([{ backgroundColor: '#f9e5a9' }, { backgroundColor: 'transparent' }], { duration: 1350, easing: 'ease-out' })
      }
      if (old.top === to.top && old.left === to.left && old.height === to.height) continue
      row.animate([
        { transform: `translate(${old.left - to.left}px, ${old.top - to.top}px)`, height: `${old.height}px`, overflow: 'clip' },
        { transform: 'none', height: `${to.height}px`, overflow: 'clip' },
      ], { duration: 760, easing: 'cubic-bezier(.22,.86,.28,1)' })
    }
  }, [line, key, heights])

  // New minutes fly from their hour to the tray.
  const earned = main ? kidMinutes(main).minutes : 0
  const watch = line.cards.find((p) => p.screen && p.parts[0]?.kidId === main?.kid.id)
  const had = useRef(new Map<string, { n: number; marks: Record<string, number> }>())
  useLayoutEffect(() => {
    const was = main && had.current.get(main.kid.id)
    had.current = new Map(lanes.map((l) => [l.kid.id, { n: kidMinutes(l).minutes, marks: l.plan.marks }]))
    if (!main || !was || earned <= was.n || calm()) return
    const block = Object.entries(main.plan.marks).find(([b, m]) => m > (was.marks[b] ?? 0))?.[0]
    const from = block && [...box.current?.querySelectorAll<HTMLElement>('[data-reward]') ?? []].find((r) => r.dataset.reward === `kid-${main.kid.id}-${block}`)
    const slots = box.current?.querySelectorAll<HTMLElement>('.is-tray i')
    if (!from || !slots || typeof from.animate !== 'function') return
    const a = from.getBoundingClientRect()
    for (let i = was.n / 10; i < earned / 10; i++) {
      const slot = slots[i]
      if (!slot) break
      const b = slot.getBoundingClientRect(), fly = document.createElement('i')
      const x = a.left + 10, y = Math.min(window.innerHeight - 60, Math.max(20, a.top + 16))
      fly.className = 'mt-fly'
      fly.style.cssText = `left:${x}px;top:${y}px;--b:${brickColor(i)}`
      document.body.append(fly)
      const dx = b.left - x, dy = b.top - y, n = i - was.n / 10
      const flight = fly.animate([{ transform: 'none' }, { transform: `translate(${dx / 2}px, ${dy / 2 - 90}px) scale(1.9) rotate(-14deg)`, offset: .5 }, { transform: `translate(${dx}px, ${dy}px)` }], { duration: 850, delay: n * 140, easing: 'ease-in-out', fill: 'both' })
      const land = () => fly.remove()
      flight.onfinish = land; flight.oncancel = land
      slot.animate([{ opacity: 0 }, { opacity: 0, offset: .99 }, { opacity: 1 }], { duration: 850 + n * 140 })
    }
  }, [earned, main, lanes])

  const h = line.height || 1
  // Only the hours on it: a day that ends at six ends at sunset.
  const inDay = SKY.filter(([hour]) => at(date, hour) >= line.from && at(date, hour) <= line.to)
  const colors = inDay.length > 1 ? inDay : SKY.slice(3, 5)
  const sky = colors.map(([hour, c]) => `${c} ${Math.round((line.y(at(date, hour)) / h) * 100)}%`).join(', ')

  const ask = (part: Part) => {
    if (!part.block.earns || !(ymd < today || (isToday && part.card.start <= clock))) return
    const kid = lanes.find((l) => l.kid.id === part.kidId)?.kid
    if (!kid?.mark || !kid.plan?.blocks.some((b) => b.id === part.block.id)) return
    return () => { setChosen({ kid: part.kidId, ops }); setPicked({ kid: part.kidId, block: part.block.id }) }
  }
  const active = (c: Placed['card']) => !!within && c.start <= shown! && shown! < c.end
  const said = playAt !== null && shown ? [formatTimeLong(shown), ...line.cards.flatMap((p) => [
    ...(p.lane === 0 && active(p.card) ? [`You: ${p.card.title}`] : []),
    ...p.parts.filter((part) => active(part.card)).map((part) => `${part.name}: ${part.card.title}`),
  ])].join(' · ') : null

  // The box stays while the day loads: it is what gets measured.
  if (!line.cards.length) return <div className="mt" ref={box} />
  return <div className={`mt ${stacked ? 'is-stacked' : 'is-parallel'}`} ref={box} style={{ ['--gutter' as string]: `${gutter}px`, ['--lanes' as string]: lanes.length + 1 }}>
    <div className={`mt-top${said ? ' is-playing' : ''}`}>
      {canCompare && <div className="mt-switch" role="group" aria-label="Timeline view">
        <button type="button" aria-pressed={stacked} onClick={() => setByPerson(false)}><ListTree size={17} aria-hidden="true" />Timeline</button>
        <button type="button" aria-pressed={!stacked} onClick={() => setByPerson(true)}><Columns2 size={16} aria-hidden="true" />By person</button>
      </div>}
      {said && <p>{said}</p>}
      <div className="mt-play">
        {playAt !== null && !playing && <button type="button" onClick={() => setPlayAt(null)}>{isToday ? 'Back to now' : 'Stop'}</button>}
        <button type="button" aria-pressed={playing} onClick={() => { if (playing) setPlaying(false); else { if (playAt === null) setPlayAt(first); setPlaying(true) } }}>{playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}{playing ? 'Pause' : playAt !== null ? 'Keep going' : 'Play the day'}</button>
      </div>
    </div>
    <div className={`mt-sky${rain ? ' is-rain' : ''}`} style={{ backgroundImage: `linear-gradient(${sky})` }}>
      {rain && <div className="mt-rain" aria-hidden="true">{Array.from({ length: 32 }, (_, i) => <u key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `-${((i * .173) % 1.1).toFixed(2)}s` }} />)}</div>}
      {!stacked && <div className="mt-heads"><h2>You</h2>{lanes.map((l) => <h2 key={l.kid.id} aria-label={`${l.kid.name}’s day`}>{l.kid.name}</h2>)}</div>}
      <div className="mt-line" style={{ height: h }}>
        {line.periods.map(({ title, top }) => {
          const Icon = PERIODS[title]
          return <h2 key={title} className={`mt-period is-${title.toLowerCase()}`} style={{ top }}><Icon size={23} strokeWidth={1.8} aria-hidden="true" />{title}</h2>
        })}
        {line.times.map((t) => <time key={t.at.getTime()} aria-hidden="true" style={{ top: t.top, visibility: within && Math.abs(line.y(shown!) - t.top - 32) < 28 ? 'hidden' : undefined }}>{formatTimeLong(t.at).replace(/ [AP]M$/, '')}<small>{t.at.getHours() < 12 ? 'AM' : 'PM'}</small></time>)}
        {line.open.map((o) => <p key={o.key} data-key={o.key} className="mt-open" style={{ top: o.top, height: stacked ? undefined : o.height }}>{lanes.length ? 'Open for you' : 'Open'} from {formatTimeLong(o.start)} to {formatTimeLong(o.end)}</p>)}
        <ol>{line.cards.map((p) => <TimelineCard key={p.card.key} placed={p} active={active} past={!!shown && p.card.end <= shown}
          family={stacked && lanes.length > 0} ask={ask} picked={picked} pictures={pictures || p.span > 1}
          actions={controls ? actionsFor?.(p.card.itemId, p.card.drafted) : undefined}
          onOpen={p.card.itemId ? () => onSelect(p.card.itemId!) : undefined} />)}</ol>
        {within && <div ref={mark} className={`mt-now${playAt !== null ? ' is-play' : ''}`} style={{ top: line.y(shown!) }} aria-hidden="true"><span>{formatTimeLong(shown!).replace(/ [AP]M$/, '')}</span></div>}
      </div>
    </div>
    {main && <KidTray key={main.kid.id} lane={main} now={clock} today={today} picked={picked?.kid === main.kid.id ? picked.block : null} onPick={(b) => setPicked(b ? { kid: main.kid.id, block: b } : null)} onSay={onSay} busy={busy} quiet={narrow && ops.length > 0 && !picked}
      watch={watch?.screen?.minutes ? { start: watch.card.start, until: watch.screen.until } : undefined}
      selector={lanes.length > 1 && <div className="mt-switch" role="group" aria-label="Whose day">{lanes.map((l) => <button key={l.kid.id} type="button" aria-pressed={l.kid.id === main.kid.id} onClick={() => { setChosen({ kid: l.kid.id, ops }); setPicked(null) }}>{l.kid.name}</button>)}</div>} />}
  </div>
}

function Reward({ part, onPick, selected }: { part: Part; onPick?: () => void; selected: boolean }) {
  const { name, mark, tomorrow, card } = part
  const label = mark === undefined ? 'Up to 20 min' : mark === 0 ? 'Fresh start' : `${mark} min earned`
  const contents = <><Bricks of={2} filled={(mark ?? 0) / 10} from={card.start.getHours()} /><span>{label}{tomorrow && mark !== 0 && ' for tomorrow'}</span></>
  const props = { className: `mt-reward${mark !== undefined ? ' is-marked' : ''}`, 'data-reward': card.key }
  return onPick
    ? <button type="button" {...props} aria-pressed={selected} aria-label={`How did ${name} do at ${formatTimeLong(card.start)}? ${label}`} onClick={onPick}>{contents}</button>
    : <span {...props}>{contents}</span>
}

/** Each goal belongs to its own part of the event and keeps its own tap target. */
function Overlay({ part, event, active, children }: { part: Part; event: Placed['card']; active: boolean; children: ReactNode }) {
  const { card, name } = part
  const start = Math.max(event.start.getTime(), card.start.getTime())
  const end = Math.min(event.end.getTime(), card.hasEnd ? card.end.getTime() : event.end.getTime())
  const duration = event.end.getTime() - event.start.getTime()
  const different = event.title.toLowerCase() !== card.title.toLowerCase()
  // The amount already appears beside the bricks.
  const tag = card.tag?.split(' · ').filter((t) => t !== `${part.mark} minutes earned`).join(' · ')
  return <div className={`mt-overlay${active ? ' is-active' : ''}`} data-part={card.key}>
    <div className="mt-window">
      <span>{formatTimeLong(card.start)}{card.hasEnd && ` – ${formatTimeLong(card.end)}`}</span>
      {event.hasEnd && <i aria-hidden="true"><i style={{ left: `${100 * (start - event.start.getTime()) / duration}%`, width: `${100 * (end - start) / duration}%` }} /></i>}
    </div>
    <div className="mt-goal">
      <b>{name}{different && ` · ${card.title}`}</b>
      {card.tag && <span className="ld-tag">{tag || 'Draft'}</span>}
      {card.detail && <span className="ld-detail">{card.detail}</span>}
    </div>
    {children}
  </div>
}

function ActivityPicture({ title }: { title: string }) {
  const { icon, tint } = activityIcon(title)
  return <span className="mt-pic" data-icon={icon} style={{ background: tint }} aria-hidden="true" />
}

function TimelineCard({ placed: p, active, past, family, ask, picked, pictures, actions, onOpen }: {
  placed: Placed; active: (card: Placed['card']) => boolean; past: boolean; family: boolean
  ask: (part: Part) => (() => void) | undefined; picked: { kid: string; block: string } | null
  pictures: boolean; actions?: ReactNode; onOpen?: () => void
}) {
  const { card } = p
  const layered = family && p.lane === 0 && p.parts.length > 0
  const selected = (x: Part) => picked?.kid === x.kidId && picked.block === x.block.id
  const earnings = p.parts.filter((x) => x.block.earns)
  const reward = (x: Part) => x.block.earns && <Reward part={x} onPick={ask(x)} selected={selected(x)} />
  const names = [...new Map(p.parts.map((x) => [x.kidId, x.name])).values()]
  const who = [...(p.lane === 0 ? ['You'] : []), ...names].join(' & ')
  const words = <>
    <span className="ld-title">{card.title}</span>
    {card.tag && <span className="ld-tag">{card.tag}</span>}
    {card.detail && <span className="ld-detail">{card.detail}</span>}
  </>
  const cls = ['mt-card', p.span > 1 ? 'is-both' : '', layered ? 'is-layered' : '', p.lane > 0 ? 'is-kid' : '', p.screen ? 'is-screen' : '', card.small ? 'is-small' : '', card.tone ? `is-${card.tone}` : '', card.done ? 'is-done' : '', active(card) ? 'is-now' : '', past ? 'is-past' : ''].filter(Boolean).join(' ')
  return <li data-key={card.key} data-lane={p.lane} className={cls} style={{ top: p.top, height: p.height, ['--lane' as string]: p.lane, ['--span' as string]: p.span }}>
    <div className="mt-face">
      <div className="mt-main">
        {pictures && !card.small && <ActivityPicture title={card.title} />}
        <div className="mt-words">
          <span className="sr-only">{formatTimeLong(card.start)}{!family && p.lane > 0 ? `, ${who}` : ''}</span>
          {onOpen ? <button type="button" className="ld-open" onClick={onOpen}>{words}</button> : words}
        </div>
        {actions}
        {family && (layered || earnings.length < 2 || earnings.length < p.parts.length) && <span className="mt-who">{who}</span>}
        {!layered && earnings.length > 0 && <div className="mt-marks">{earnings.map((x) => <div key={x.card.key}>{p.parts.length > 1 && <b>{x.name}</b>}{reward(x)}</div>)}</div>}
      </div>
      {p.screen && p.screen.minutes > 0 && <div className="mt-watch" aria-hidden="true">
        <div style={{ width: `${100 * p.screen.minutes / DAY_CAP}%` }}><Bricks of={p.screen.minutes / 10} filled={p.screen.minutes / 10} /></div>
      </div>}
      {layered && p.parts.map((x) => <Overlay key={x.card.key} part={x} event={card} active={active(x.card)}>{reward(x)}</Overlay>)}
    </div>
    {p.tail > 12 && <span className="mt-tail" style={{ height: p.tail }} aria-hidden="true" />}
  </li>
}
