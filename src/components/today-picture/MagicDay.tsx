// src/components/today-picture/MagicDay.tsx
//
// The magic timeline (Scott, 2027-01-02, from his own renderings): one day,
// one sky. Each person is a ribbon; the ribbons meet where the family is
// together. A few things without a time hang as lanterns. There is no list.
// What shows is decided in lib/today/magicDay.ts, where in ribbons.ts.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { Archive, Check, Lock, Merge, MoonStar, Pause, Pencil, Play, Sparkles, Star, Sun, Sunrise, TvMinimal, Users } from 'lucide-react'
import type { ChangeOp } from '@/lib/canvas/changeCard'
import type { LiveDay } from '@/lib/today/liveDay'
import type { LiveKidDay } from '@/lib/today/liveKids'
import { kidLanes, kidMinutes, layout } from '@/lib/today/magicTimeline'
import { daySays, openWords, toMoments, type AwayRow, type Lantern, type Moment, type Person } from '@/lib/today/magicDay'
import type { Habit } from '@/lib/today/learned'
import { ribbons, type Ribbons } from '@/lib/today/ribbons'
import { paintSky, skyAt, type Sky } from '@/lib/today/skyPaint'
import { activityIcon } from '@/lib/today/activityIcon'
import { shortTitle } from '@/lib/today/shortTitle'
import { peopleAfter, whyNot } from '@/lib/today/joinIn'
import { formatTimeLong } from '@/lib/timeUtils'
import { worthOf } from '@/lib/kids/kidDay'
import { dayArt } from './dayArt'
import { KidTray } from './KidTray'
import { MagicSheet, type SheetOf } from './MagicSheet'
import { usePullLine, type Pull } from './usePullLine'
import '@/styles/magic-day.css'

const PAPER = { lit: '#f9f8ef', dark: '#081729' }
const SKIES = [['Daylight', Sun], ['Dawn', Sunrise], ['Moonlight', MoonStar]] as const
type Pick = (typeof SKIES)[number][0]
const SKY_KEY = 'symphony-magic-sky'
const readSky = (): Pick | null => { try { const v = localStorage.getItem(SKY_KEY); return SKIES.some(([s]) => s === v) ? v as Pick : null } catch { return null } }

const calm = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** It stands for a routine, and nothing more pressing needs the line. */
const standing = (m: Moment) => !!m.card.standsFor && (!m.card.tone || m.card.tag === 'New')
const clockWords = (a: Date, b: Date | null) => {
  const from = formatTimeLong(a), to = b && formatTimeLong(b)
  if (!to) return from
  const tidy = (s: string) => s.replace(':00', '')
  return `${from.slice(-2) === to.slice(-2) ? tidy(from).slice(0, -3) : tidy(from)}–${tidy(to)}`
}
const PLAY_MS = 14_800

export interface MagicDayProps {
  date: Date
  ymd: string
  today: string
  day: LiveDay
  kids: readonly LiveKidDay[]
  ops: readonly ChangeOp[]
  people: readonly Person[]
  meId?: string | null
  /** The people picked by name; nobody means everyone. */
  only: readonly string[]
  onOnly: (ids: readonly string[]) => void
  lanterns: readonly Lantern[]
  away: readonly AwayRow[]
  habits: readonly Habit[]
  /** All-day things and dinner, beside the date. */
  kicker: readonly string[]
  note?: string | null
  rain?: boolean
  /** Prepared for the whole day, and not about one thing on it. */
  prepared?: { count: number; card: ReactNode }
  nav: ReactNode
  onSay: (words: string) => void
  busy: boolean
  /** Put exactly these people on it. Absent = the lines can't be pulled. */
  onPeople?: (moment: Moment, ids: string[], said: string) => void
  onHot?: (el: HTMLElement | null) => void
  sheet: Omit<Parameters<typeof MagicSheet>[0], 'of' | 'onClose' | 'people' | 'now' | 'today' | 'ymd' | 'minutes' | 'onSay' | 'kidOf' | 'joinOf' | 'onPlan' | 'onSaid'>
  children: ReactNode
}

export function MagicDay({ date, ymd, today, day, kids, ops, people, meId, only, onOnly, lanterns, away: put, habits, kicker, note, rain = false, prepared, nav, onSay, busy, onPeople, onHot, sheet, children }: MagicDayProps) {
  const root = useRef<HTMLDivElement>(null), strip = useRef<HTMLDivElement>(null), scene = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(960)
  const [shore, setShore] = useState(0)
  useLayoutEffect(() => {
    const el = root.current
    if (!el || typeof ResizeObserver !== 'function') return
    const see = () => { if (el.clientWidth > 0) setWidth(el.clientWidth); setShore(scene.current?.offsetHeight ?? 0) }
    see()
    const o = new ResizeObserver(see)
    o.observe(el)
    return () => o.disconnect()
  }, [])
  const phone = width < 700
  // Cards glide when the day changes, not while the page is opening.
  const [ready, setReady] = useState(false)
  useEffect(() => { const t = setTimeout(() => setReady(true), 400); return () => clearTimeout(t) }, [])

  const isToday = ymd === today
  const [clock, setClock] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 20_000); return () => clearInterval(t) }, [])

  const [chosen, setChosen] = useState<Pick | null>(readSky)
  const usual: Pick = isToday ? skyAt(clock) : 'Daylight', sky = chosen ?? usual, lit = sky === 'Daylight'
  const chooseSky = (s: Pick) => {
    const to = s === usual ? null : s
    setChosen(to)
    try { if (to) localStorage.setItem(SKY_KEY, to); else localStorage.removeItem(SKY_KEY) } catch { /* this visit only */ }
  }

  const lanes = useMemo(() => kidLanes(kids, ops, ymd), [kids, ops, ymd])
  const me = Math.max(0, people.findIndex((p) => p.id === meId))
  const moments = useMemo(() => {
    const placed = layout({ day, lanes, width: 800, pictures: false, stacked: true }).cards
    const mine = toMoments(placed, people, meId)
    const ideas = habits.flatMap((h): Moment[] => {
      if (!h.time) return []
      const [hour, minute] = h.time.split(':').map(Number), start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute), end = new Date(start.getTime() + 30 * 60_000)
      // An idea never lands on top of something real.
      if (mine.some((m) => m.who.includes(me) && m.start < end && start < m.end)) return []
      return [{ key: `habit-${h.key}`, title: h.title, start, end, who: [me], parts: [], small: false, learned: h,
        card: { kind: 'card', key: h.key, title: h.title, detail: '', start, end, hasEnd: false, room: '', small: false, done: false, drafted: false } }]
    })
    return [...mine, ...ideas].sort((a, b) => a.start.getTime() - b.start.getTime())
  }, [day, lanes, people, meId, habits, date, me])

  const nowMinute = Math.floor(clock.getTime() / 60_000)
  const line = useMemo(() => {
    const now = isToday ? nowMinute * 60_000 : null
    const at = (h: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), h).getTime()
    const first = moments[0]?.start.getTime() ?? at(7), last = moments.length ? Math.max(...moments.map((m) => m.end.getTime())) : at(21)
    return ribbons({ moments, people: people.length, width, phone, from: new Date(Math.min(first, now ?? first) - 15 * 60_000), to: new Date(Math.max(last, now ?? last) + 45 * 60_000) })
  }, [moments, people.length, width, phone, isToday, nowMinute, date])

  // Play the day: the clock runs along the ribbons and each thing lights up.
  const [playing, setPlaying] = useState(false)
  const [played, setPlayed] = useState<number | null>(null)
  useEffect(() => {
    if (!playing) return
    const slow = calm(), t = setInterval(() => setPlayed((p) => Math.min(1, (p ?? 0) + (slow ? 0.07 : 40 / PLAY_MS))), slow ? 1000 : 40)
    return () => clearInterval(t)
  }, [playing])
  if (playing && played !== null && played >= 1) { setPlaying(false); setPlayed(null) }
  const playPos = played === null ? null : line.start + (line.end - line.start) * played
  const shown = playPos !== null ? line.timeAt(playPos) : isToday ? clock : null
  const shownPos = playPos ?? (shown ? line.pos(shown) : null)
  useEffect(() => {
    if (playPos === null) return
    const el = phone ? root.current?.querySelector<HTMLElement>('.mgd-scroll') : strip.current
    if (phone) el?.scrollTo?.({ top: (scene.current?.offsetHeight ?? 0) + playPos - el.clientHeight / 2 })
    else el?.scrollTo?.({ left: playPos - el.clientWidth / 2 })
  }, [playPos, phone])

  // Opened part-way through a long day: start at now.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current || !isToday || shownPos === null || !moments.length) return
    opened.current = true
    if (!phone && line.width > width) strip.current?.scrollTo?.({ left: shownPos - width * 0.35 })
  }, [isToday, shownPos, moments.length, phone, line.width, width])

  // The sky: painted once for each size and light.
  const back = useRef<HTMLCanvasElement>(null), noon = useRef<HTMLCanvasElement>(null), night = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    if (back.current) paintSky(back.current, sky, { shore, paper: lit ? PAPER.lit : PAPER.dark, bright: lit })
  }, [sky, lit, width, shore])
  const running = played !== null
  useLayoutEffect(() => {
    if (!running) return
    const how = { shore, paper: lit ? PAPER.lit : PAPER.dark, bright: lit }
    if (noon.current) paintSky(noon.current, 'Day' satisfies Sky, how)
    if (night.current) paintSky(night.current, 'Moonlight', how)
  }, [running, lit, width, shore])
  const minutes = shown ? shown.getHours() * 60 + shown.getMinutes() : 0, part = (n: number) => Math.min(1, Math.max(0, n))
  const noonShows = running ? part((minutes - 372) / 207) * part((1050 - minutes) / 120) : 0, nightShows = running ? part((minutes - 1000) / 145) : 0

  const focus = useMemo(() => only.flatMap((id) => { const i = people.findIndex((p) => p.id === id); return i < 0 ? [] : [i] }), [only, people])
  const inView = (i: number) => !focus.length || focus.includes(i)
  const away = useMemo(() => put.filter((a) => !a.other), [put])
  // The child picked last: what opens under the day is about one of them.
  const child = focus.filter((i) => people[i].kid).at(-1) ?? null
  const [open, setOpen] = useState<SheetOf | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const plan = (kidId: string, part?: string) => {
    const kid = kids.find((k) => k.id === kidId)
    if (kid) setOpen({ kind: 'plan', kid, part, drafting: ops.some((o) => o.kid?.kind === 'day' && o.kid.kidId === kidId && o.kid.day === ymd) })
  }
  const laneOf = (i: number | null) => (i === null ? undefined : lanes.find((l) => l.kid.id === people[i]?.id))
  const tray = laneOf(child)
  // A child chosen: their ribbon stays in view beside what opens under it, and
  // what hangs above moves no more than it must.
  useEffect(() => {
    const box = root.current?.querySelector<HTMLElement>('.mgd-scroll'), score = box?.querySelector<HTMLElement>('.mgd-score')
    if (child === null || phone || !box || !score) return
    box.scrollTo?.({ top: Math.max(0, Math.min(scene.current?.offsetHeight ?? 0, score.offsetTop + score.offsetHeight - box.clientHeight)), behavior: calm() ? 'auto' : 'smooth' })
  }, [child, phone])
  const ink = (i: number) => (lit ? people[i]?.day : people[i]?.night) ?? '#79baff'
  const minutesOf = useMemo(() => new Map(lanes.map((l) => [l.kid.id, kidMinutes(l).minutes])), [lanes])

  // Bring the first thing a new draft changed into view.
  const tell = useRef(onHot), words = useRef(new Map<string, string>())
  useEffect(() => { tell.current = onHot })
  useLayoutEffect(() => {
    const cards = [...root.current?.querySelectorAll<HTMLElement>('.mgd-moment') ?? []], was = words.current
    const hot = was.size ? cards.find((c) => c.classList.contains('is-changed') && was.get(c.dataset.key!) !== c.textContent) : undefined
    words.current = new Map(cards.map((c) => [c.dataset.key!, c.textContent ?? '']))
    if (!hot) return
    tell.current?.(hot)
    if (!phone && typeof strip.current?.scrollTo === 'function') strip.current.scrollTo({ left: parseFloat(hot.style.left) - strip.current.clientWidth / 2, behavior: calm() ? 'auto' : 'smooth' })
  }, [moments, phone])

  // Pulling someone's line onto a card, or off it.
  const board = useRef<HTMLDivElement>(null)
  const [notice, setNotice] = useState<string | null>(null)
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(null), 9000); return () => clearTimeout(t) }, [notice])
  const shut = (m: Moment) => (busy ? 'One moment.' : whyNot(m, sheet.itemOf(m.card.itemId), ops))
  const always = (m: Moment) => sheet.itemOf(m.card.itemId)?.type === 'routine'
  /** What can't be done, in words; null once it is. */
  const join = (m: Moment, who: number, on: boolean): string | null => {
    const no = shut(m)
    if (no || !onPeople) return no
    if (m.who.includes(who) === on) return null
    const next = peopleAfter(m, who, on, people, meId)
    if ('say' in next) return next.say
    onPeople(m, next.ids, `${people[who].name} ${on ? 'joined' : 'is off'} “${shortTitle(m.card.title)}”${always(m) ? ', every time' : ''}`)
    return null
  }
  const dropped = (p: Pull) => {
    const on = moments.find((m) => m.key === p.over), off = p.away ? moments.find((m) => m.key === p.from) : undefined
    setNotice(on && p.over !== p.from ? join(on, p.who, true) : off ? join(off, p.who, false) : null)
  }
  const { pull, hold, wasPull } = usePullLine({ root, board, upright: phone, off: !onPeople || busy || running, onDrop: dropped,
    scroller: () => (phone ? root.current?.querySelector<HTMLElement>('.mgd-scroll') : strip.current) })
  const holdLine = (e: ReactPointerEvent<Element>, who: number) => {
    const box = board.current?.getBoundingClientRect()
    const p = box ? (phone ? e.clientY - box.top : e.clientX - box.left) : 0
    // Beside a card they are on: it is that card's end of the line.
    const far = (i: number) => Math.max(line.tiles[i].a - p, 0, p - line.tiles[i].b)
    const near = moments.map((m, i) => ({ m, i })).filter(({ m, i }) => m.who.includes(who) && far(i) < 34).sort((a, b) => far(a.i) - far(b.i))[0]
    hold(e, who, near?.m.key)
  }
  const held = pull && moments.find((m) => m.key === (pull.over ?? (pull.away ? pull.from : undefined)))
  const pullWords = !pull ? '' : !held || (pull.over && pull.over === pull.from) ? people[pull.who].name
    : pull.away ? `Take ${people[pull.who].name} off${always(held) ? ', every time' : ''}`
      : held.who.includes(pull.who) ? `${people[pull.who].name} is already there` : shut(held) ? 'Not this one' : `Add ${people[pull.who].name}${always(held) ? ', every time' : ''}`

  const says = daySays(moments, me, running ? shown : isToday ? clock : null)
  // The next thing that is yours: lit like the sun on it.
  const upNext = isToday && !running ? moments.find((m) => m.who.includes(me) && !m.card.done && m.start > clock)?.key : undefined
  const due = away.filter((a) => a.kind === 'due').length
  const place = (along: number, across: number): CSSProperties => (phone ? { top: along, left: across } : { left: along, top: across })
  const at = (w: number, n: number): CSSProperties => (phone ? { top: 0, left: w } : { top: w, left: n })

  return <div className={`mgd${lit ? ' is-lit' : ''}${phone ? ' is-phone' : ''}${running ? ' is-playing' : ''}${ready ? ' is-ready' : ''}${onPeople ? ' can-pull' : ''}${pull ? ' is-pulling' : ''}`} ref={root} data-sky={sky}>
    <div className="mgd-scroll">
      <div className="mgd-page">
        <canvas ref={back} className="mgd-sky" aria-hidden="true" />
        <canvas ref={noon} className="mgd-sky" aria-hidden="true" style={{ opacity: noonShows }} />
        <canvas ref={night} className="mgd-sky" aria-hidden="true" style={{ opacity: nightShows }} />
        {!lit && FLIES}
        {rain && <div className="mgd-rain" aria-hidden="true">{Array.from({ length: 30 }, (_, i) => <u key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `-${((i * 0.173) % 1.1).toFixed(2)}s` }} />)}</div>}
        <div className="mgd-scene" ref={scene}>
          <div className="mgd-nav">{nav}</div>
          <div className="mgd-intro">
            <p className="mgd-kicker"><Sunrise aria-hidden="true" />{[date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }), ...kicker].map((k, i) => <span key={k}>{i > 0 && <i aria-hidden="true" />}{k}</span>)}</p>
            <h1>{date.toLocaleDateString('en-US', { weekday: 'long' })}</h1>
            <p className="mgd-says">{note ?? <>{shortTitle(says.text)} {says.strong && <b>{says.strong}</b>}</>}</p>
            <div className="mgd-tools">
              <button type="button" className="mgd-play" aria-pressed={playing} onClick={() => { if (playing) setPlaying(false); else { setPlayed((p) => p ?? 0); setPlaying(true) } }}>{playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}{playing ? 'Pause' : running ? 'Keep going' : 'Play the day'}</button>
              {running && !playing && <button type="button" className="mgd-play" onClick={() => setPlayed(null)}>{isToday ? 'Back to now' : 'Stop'}</button>}
              <div className="mgd-skies" role="group" aria-label="The light">{SKIES.map(([s, Icon]) => <button key={s} type="button" aria-label={s} title={s} aria-pressed={sky === s} onClick={() => chooseSky(s)}><Icon aria-hidden="true" />{sky === s && <span>{s}</span>}</button>)}</div>
              {focus.length > 0 && <button type="button" className="mgd-play" onClick={() => { onOnly([]); setPicked(null) }}><Users aria-hidden="true" />Show everyone</button>}
              {prepared && prepared.count > 0 && <button type="button" className="mgd-play" onClick={() => setOpen({ kind: 'prep', card: prepared.card })}><Sparkles aria-hidden="true" />{prepared.count} {prepared.count === 1 ? 'note' : 'notes'} ready</button>}
            </div>
          </div>
          {lanterns.length > 0 && <ul className="mgd-lanterns" aria-label="Any time" style={{ ['--n' as string]: lanterns.length }}>{lanterns.map((l, i) => <li key={l.key}>
            <button type="button" className={`mgd-lantern${l.tag ? ' is-changed' : ''}${l.done ? ' is-done' : ''}${l.learned ? ' is-learned' : ''}`} onClick={() => setOpen({ kind: 'lantern', lantern: l })}>
              <Glass n={i} />
              <span className="mgd-tag">{l.learned ? <Star aria-label="Symphony’s idea" /> : l.secret ? <Lock aria-label="Only you" /> : null}<span>{shortTitle(l.title)}</span>{l.tag && <small>{l.tag}</small>}</span>
            </button>
          </li>)}</ul>}
          {due > 0 && <button type="button" className="mgd-due" onClick={() => setOpen({ kind: 'away' })}>{due} more due</button>}
        </div>

        <section className="mgd-score" aria-label="Timeline" style={{ height: line.height }}>
          <div className="mgd-names" role="group" aria-label="Show only these people">{people.map((p, i) => <button key={p.id} type="button" className="mgd-name" aria-pressed={focus.includes(i)} style={{ ...at(line.lanes[i], phone ? 0 : 18), ['--thread' as string]: ink(i), opacity: inView(i) ? 1 : 0.5 }}
            title={onPeople ? `Pull ${p.name}’s line onto something to add them` : undefined} onPointerDown={(e) => hold(e, i)}
            onClick={() => { if (wasPull()) return; onOnly(only.includes(p.id) ? only.filter((id) => id !== p.id) : [...only, p.id]); setPicked(null) }}>
            <span className="mgd-initial" aria-hidden="true">{p.initial}</span>
            <span>{p.name}{laneOf(i) && <small><TvMinimal aria-hidden="true" />{minutesOf.get(p.id) ?? 0} min</small>}</span>
          </button>)}</div>
          <div className="mgd-strip" ref={strip}>
            <div className="mgd-line" ref={board} style={{ width: line.width, height: line.height }}>
              <Threads line={line} people={people} ink={ink} focus={focus} phone={phone} now={shownPos} pull={pull} onHold={onPeople && holdLine} />
              {shown && shownPos !== null && <p className="mgd-clock" style={phone ? { top: shownPos, left: 42 } : { left: Math.min(line.width - 46, shownPos), top: 20 }}><i aria-hidden="true" />{formatTimeLong(shown)}</p>}
              {line.open.map((o) => <p key={o.from.getTime()} className="mgd-open" style={phone ? { top: (o.a + o.b) / 2, left: width / 2 } : { left: (o.a + o.b) / 2, top: 20, visibility: shownPos !== null && Math.abs(shownPos - (o.a + o.b) / 2) < 110 ? 'hidden' : undefined }}><Sunrise aria-hidden="true" />{openWords(o.from, o.to)}</p>)}
              {moments.length === 0 && <p className="mgd-open is-all" style={{ left: phone ? width / 2 : (line.width + 150) / 2, top: line.height / 2 }}>The whole day is open</p>}
              {!phone && line.ticks.map((t) => <time key={t.at.getTime()} className="mgd-tick" aria-hidden="true" style={{ left: t.pos }}>{formatTimeLong(t.at).replace(':00', '')}</time>)}
              <ol className="mgd-moments">{moments.map((m, i) => {
                const t = line.tiles[i], on = !!shown && m.start <= shown && shown < m.end, over = !!shown && m.end <= shown
                return <li key={m.key} className={['mgd-moment', m.small ? 'is-small' : '', m.card.tone ? `is-${m.card.tone}` : '', m.card.done ? 'is-done' : '', m.learned ? 'is-learned' : '', on ? 'is-now' : '', over ? 'is-past' : '', m.key === upNext ? 'is-next' : '', pull ? (held === m && !shut(m) ? (pull.away ? 'is-leaving' : m.who.includes(pull.who) ? '' : 'is-joining') : shut(m) ? 'is-shut' : '') : '', hue(m.title)].filter(Boolean).join(' ')} data-key={m.key}
                  style={{ ...place((t.a + t.b) / 2, t.mid), width: phone ? t.size : t.b - t.a, height: phone ? t.b - t.a : t.size, opacity: !focus.length || m.who.some(inView) ? undefined : 0.35 }}>
                  <button type="button" onClick={() => setOpen({ kind: 'moment', key: m.key })} aria-label={`${clockWords(m.start, m.card.hasEnd ? m.end : null)}, ${m.title}, ${m.who.map((w) => people[w]?.name).join(' and ')}${m.card.tag && m.card.tone ? `, ${m.card.tag}` : ''}${m.card.standsFor ? `, counts as ${m.card.standsFor.routine}` : ''}${m.card.done ? ', done' : ''}${m.learned ? ', Symphony’s idea' : ''}`}>
                    <Art title={m.title} />
                    <span className="mgd-when">{m.card.done && <Check aria-hidden="true" />}{m.learned && <Star aria-hidden="true" />}{clockWords(m.start, m.card.hasEnd && !m.small ? m.end : null)}</span>
                    <span className="mgd-what" style={{ WebkitLineClamp: t.lines }}>{m.title}</span>
                    <Credit moment={m} />
                    {standing(m) ? <span className="mgd-change is-for"><Merge aria-hidden="true" /><span>{shortTitle(m.card.standsFor!.routine)}</span></span> : m.card.tag && m.card.tone && <span className="mgd-change">{m.card.tone === 'clash' ? 'Overlaps' : m.card.tag}</span>}
                  </button>
                  {m.who.flatMap((w) => [0, 1].map((side) => <i key={`${w}${side}`} className="mgd-dot" aria-hidden="true" style={{ background: ink(w), ...(phone ? { left: `calc(50% + ${t.off[w]}px)`, top: `${side * 100}%` } : { top: `calc(50% + ${t.off[w]}px)`, left: `${side * 100}%` }) }} />))}
                </li>
              })}</ol>
              {pull && <p className="mgd-pulled" aria-hidden="true" style={{ left: Math.min(line.width - 70, Math.max(70, pull.px)), top: pull.py < 74 ? pull.py + 42 : pull.py - (phone ? 58 : 42), ['--thread' as string]: ink(pull.who) }}>{pullWords}</p>}
            </div>
          </div>
        </section>
      </div>
    </div>
    <footer className="mgd-foot">
      <p className={`mgd-notice${notice ? '' : ' sr-only'}`} aria-live="polite">{notice}</p>
      {tray && <div className="mgd-tray"><KidTray key={tray.kid.id} lane={tray} now={clock} today={today} picked={picked} onPick={setPicked} onSay={onSay} busy={busy} onEdit={tray.kid.save && ymd >= today ? () => plan(tray.kid.id) : undefined} /></div>}
      {!tray && child !== null && <div className="mgd-tray mgd-noplan"><p>{people[child].name} has no path to screen time {isToday ? 'today' : 'on this day'} yet.</p><button type="button" disabled={busy} onClick={() => onSay(`Plan ${people[child].name}’s ${isToday ? 'day, from now on' : 'day'}: the times screen time can be earned, what earns it each time, and when to use it.`)}><Sparkles aria-hidden="true" />Ask Symphony for one</button>{ymd >= today && kids.find((k) => k.id === people[child].id)?.save && <button type="button" className="is-quiet" onClick={() => plan(people[child].id)}><Pencil aria-hidden="true" />Set it up myself</button>}</div>}
      {children}
      {away.length > 0 && <button type="button" className="mgd-away" onClick={() => setOpen({ kind: 'away' })}><Archive aria-hidden="true" />{away.length} put away</button>}
    </footer>
    {open && <MagicSheet key={open.kind} {...sheet} away={away} onPlan={plan} onSaid={setNotice} of={open.kind === 'moment' ? { kind: 'moment', moment: moments.find((m) => m.key === open.key), key: open.key } : open.kind === 'lantern' ? { kind: 'lantern', lantern: lanterns.find((l) => l.key === open.lantern.key) ?? open.lantern } : open}
      people={people} now={clock} today={today} ymd={ymd} minutes={minutesOf}
      joinOf={(m) => (onPeople && !shut(m) ? { always: always(m), set: (who, on) => join(m, who, on) } : undefined)} onSay={onSay} kidOf={(id) => lanes.find((l) => l.kid.id === id)} onClose={() => setOpen(null)} />}
  </div>
}

const hue = (title: string) => (/\b(tidy|clean|laundry|wash|put away)\b/i.test(title) ? 'is-tidy' : /\b(bed|bedtime|lights out|pajamas)\b/i.test(title) ? 'is-bed' : /\b(walk|hike|outing|park|family)\b/i.test(title) ? 'is-walk' : '')

const FLIES = <div className="mgd-flies" aria-hidden="true">{Array.from({ length: 17 }, (_, n) => <i key={n} style={{ left: `${3 + ((n * 31.41) % 94)}%`, top: `${((n * 1.72) % 1.07) * 100}%`, animationDelay: `${-n * 1.23}s`, animationDuration: `${4 + (n % 5)}s` }} />)}</div>

/** His own drawing when there is one, else the little picture for the activity. */
export function Art({ title }: { title: string }) {
  const own = dayArt(title)
  return own ? <svg className="mgd-art" viewBox="0 0 52 38" aria-hidden="true" dangerouslySetInnerHTML={{ __html: own }} /> : <span className="mgd-art is-icon" aria-hidden="true" data-icon={activityIcon(title).icon} />
}

/** Minutes a child can earn here, and what they have. */
function Credit({ moment: m }: { moment: Moment }) {
  if (m.screen) return <span className="mgd-credit"><TvMinimal aria-hidden="true" />{m.screen.minutes ? `${m.screen.minutes} min` : 'Earn it first'}</span>
  const earns = m.parts.filter((p) => p.block.earns)
  if (!earns.length) return null
  const kids = [...new Map(earns.map((p) => [p.kidId, p.name]))].map(([id, name]) => {
    const own = earns.filter((p) => p.kidId === id)
    return { name, got: own.reduce((n, p) => n + (p.mark ?? 0), 0), of: own.reduce((n, p) => n + worthOf(p.block), 0), marked: own.some((p) => p.mark !== undefined) }
  })
  const words = kids.every((k) => !k.marked) ? `Up to ${kids[0].of} min` : kids.length === 1 ? `${kids[0].got} of ${kids[0].of} min` : kids.map((k) => `${k.name[0]} ${k.got}`).join(' · ')
  return <span className="mgd-credit"><TvMinimal aria-hidden="true" />{words}</span>
}

function Glass({ n }: { n: number }) {
  const id = `mgd-glass-${n}`
  return <span className="mgd-silk" aria-hidden="true"><svg viewBox="0 0 50 74"><defs><radialGradient id={id} r="59%"><stop stopColor="#fffcd9" /><stop offset=".43" stopColor="#ffe49a" /><stop offset=".76" stopColor="#ffb350" /><stop offset="1" stopColor="#cf5b32" /></radialGradient></defs>
    <path d="M25 45v19M21 47v7m8-7v7" stroke="#e99d46" strokeWidth="1.5" /><path fill="#d67339" d="M24 60h2l2 11h-6Z" /><circle cx="25" cy="57" r="2" fill="#ffbd5a" />
    <rect x="3" y="4" width="44" height="44" rx="18" fill={`url(#${id})`} stroke="#ffd37c" strokeWidth=".6" />
    <g stroke="#ad551d" strokeWidth=".65" opacity=".48" fill="none"><path d="M13 6Q1 26 13 46m24-40q12 20 0 40M20 5q-6 21 0 42m10-42q6 21 0 42" />{[[8, 10], [5, 15], [3, 21], [3, 27], [4, 33], [6, 39], [10, 44]].map(([x, y]) => <path key={y} d={`M${x} ${y}Q25 ${y + 2} ${50 - x} ${y}`} />)}</g>
    <g fill="#6e432d" stroke="#ecab57" strokeWidth=".7"><rect x="15" y="1" width="20" height="5" rx="2" /><rect x="15" y="46" width="20" height="5" rx="2" /></g></svg></span>
}

const numbers = (d: string) => d.match(/-?\d+(?:\.\d+)?/g)!.map(Number)
const shape = (d: string) => d.replace(/-?\d+(?:\.\d+)?/g, '#')

/** A line held at one point: from its own lane, out to the hand, and back. */
function bent(lane: number, { px, py }: Pull, phone: boolean): string {
  const along = phone ? py : px, across = phone ? px : py, r = Math.min(230, Math.max(110, Math.abs(across - lane) * 0.9))
  const at = (a: number, c: number) => (phone ? `${c} ${a}` : `${a} ${c}`), k = r * 0.5
  return `M${at(along - r, lane)}C${at(along - r + k, lane)} ${at(along - k, across)} ${at(along, across)}C${at(along + k, across)} ${at(along + r - k, lane)} ${at(along + r, lane)}`
}

/** The ribbons. They flow to where a change puts them, with a light running
 *  along each; standing still for anyone who asked for less motion. */
function Threads({ line, people, ink, focus, phone, now, pull, onHold }: { line: Ribbons; people: readonly Person[]; ink: (i: number) => string; focus: readonly number[]; phone: boolean; now: number | null; pull: Pull | null; onHold?: (e: ReactPointerEvent<Element>, who: number) => void }) {
  const svg = useRef<SVGSVGElement>(null), was = useRef<string[]>([])
  useLayoutEffect(() => {
    const before = was.current, after = line.paths
    was.current = after
    const groups = [...svg.current?.querySelectorAll<SVGGElement>('[data-thread]') ?? []]
    const draw = (i: number, d: string) => groups[i]?.querySelectorAll('path').forEach((p) => p.setAttribute('d', d))
    if (calm() || before.length !== after.length || before.every((d, i) => d === after[i])) { after.forEach((d, i) => draw(i, d)); return }
    let frame = 0
    const began = performance.now()
    const pairs = after.map((d, i) => (shape(d) === shape(before[i]) ? [numbers(before[i]), numbers(d)] as const : null))
    const step = (t: number) => {
      const m = Math.min(1, Math.max(0, (t - began) / 760)), k = m < 0.5 ? 4 * m ** 3 : 1 - (-2 * m + 2) ** 3 / 2
      after.forEach((d, i) => {
        const pair = pairs[i]
        if (!pair) { draw(i, d); if (groups[i]) groups[i].style.strokeOpacity = String(k); return }
        let n = 0
        draw(i, d.replace(/-?\d+(?:\.\d+)?/g, () => { const v = pair[0][n] + (pair[1][n] - pair[0][n]) * k; n++; return v.toFixed(1) }))
      })
      if (m < 1) frame = requestAnimationFrame(step)
    }
    step(began)
    frame = requestAnimationFrame(step)
    return () => { cancelAnimationFrame(frame); after.forEach((d, i) => { draw(i, d); if (groups[i]) groups[i].style.strokeOpacity = '' }) }
  }, [line.paths])

  useEffect(() => {
    const groups = [...svg.current?.querySelectorAll<SVGGElement>('[data-thread]') ?? []]
    const lines = groups.map((g) => g.querySelector<SVGPathElement>('path:last-of-type')), lights = groups.map((g) => g.querySelector<SVGGElement>('.mgd-light'))
    if (calm() || typeof lines[0]?.getTotalLength !== 'function') return
    let frame = 0, last = 0
    const run = (t: number) => {
      frame = requestAnimationFrame(run)
      if (t - last < 40 || document.hidden) return
      last = t
      lines.forEach((p, i) => {
        const phase = (t / (15_300 + i * 1250) + 0.16 + i * 0.27) % 1, at = p!.getPointAtLength(p!.getTotalLength() * phase)
        lights[i]?.setAttribute('transform', `translate(${at.x} ${at.y})`)
        lights[i]?.setAttribute('opacity', String(Math.min(1, phase * 13, (1 - phase) * 13)))
      })
    }
    frame = requestAnimationFrame(run)
    return () => cancelAnimationFrame(frame)
  }, [people.length])

  return <svg ref={svg} className="mgd-threads" width={line.width} height={line.height} aria-hidden="true">
    {!phone && <line className="mgd-axis" x1={line.start} x2={line.width - 10} y1={line.height - 28} y2={line.height - 28} />}
    {!phone && line.ticks.map((t) => <line key={t.at.getTime()} className="mgd-axis" x1={t.pos} x2={t.pos} y1={line.height - 28} y2={line.height - 23} />)}
    {!phone && line.open.filter((o) => o.b - o.a > 168).map((o) => { const mid = (o.a + o.b) / 2; return <path key={o.from.getTime()} className="mgd-span" d={`M${o.a + 8} 26V20H${mid - 72}M${o.b - 8} 26V20H${mid + 72}`} /> })}
    {people.map((p, i) => <g key={p.id} data-thread={i} fill="none" stroke={ink(i)} strokeLinecap="round" style={{ opacity: pull ? (pull.who === i ? 0.35 : 0.6) : !focus.length || focus.includes(i) ? 1 : 0.16 }}>
      {onHold && <path className="mgd-grip" onPointerDown={(e) => onHold(e, i)} />}
      <path strokeWidth="12" opacity=".06" /><path strokeWidth="6" opacity=".14" /><path strokeWidth="2.6" />
      <g className="mgd-light" opacity="0" fill={ink(i)} stroke="none"><circle r="8" opacity=".15" /><circle r="4" opacity=".4" /><circle r="1.8" fill="#fff8e6" /></g>
    </g>)}
    {pull && <g className="mgd-pull" fill="none" stroke={ink(pull.who)} strokeLinecap="round">
      {[['14', '.14'], ['3.2', '1']].map(([w, o]) => <path key={w} strokeWidth={w} opacity={o} d={bent(line.lanes[pull.who], pull, phone)} />)}
      <circle cx={pull.px} cy={pull.py} r="13" fill={ink(pull.who)} stroke="none" />
    </g>}
    {now !== null && <line className="mgd-now" {...(phone ? { x1: 12, x2: line.width - 12, y1: now, y2: now } : { x1: now, x2: now, y1: 34, y2: line.height - 28 })} />}
  </svg>
}
