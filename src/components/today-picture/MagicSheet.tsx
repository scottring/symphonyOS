// What opens from the magic timeline (MagicDay.tsx): one thing, what was
// prepared about it, how a child did, and what you can do with it. Also the
// drawer of what was put away. One at a time, over the day.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, Check, Clock, Eye, EyeOff, Merge, MessageCircle, Pencil, Sparkles, Split, Star, TvMinimal, Undo2, X } from 'lucide-react'
import type { TimelineItem } from '@/types/timeline'
import { howOf, marksFor, worthOf, type KidHow } from '@/lib/kids/kidDay'
import { isOpenToMark } from '@/lib/today/kidMark'
import type { KidLane } from '@/lib/today/magicTimeline'
import type { Pair } from '@/lib/today/liveDay'
import type { PairKind } from '@/lib/today/sameThing'
import type { AwayRow, Lantern, Moment, Person } from '@/lib/today/magicDay'
import type { Habit } from '@/lib/today/learned'
import { formatTimeLong } from '@/lib/timeUtils'
import type { LiveKidDay } from '@/lib/today/liveKids'
import { Art } from './MagicDay'
import { KidPlanEdit } from './KidPlanEdit'

export type SheetOf =
  | { kind: 'moment'; key: string; moment?: Moment }
  | { kind: 'lantern'; lantern: Lantern }
  | { kind: 'away' }
  | { kind: 'prep'; card: ReactNode }
  /** A kid's goals and prizes, by hand; `part` opens first. */
  | { kind: 'plan'; kid: LiveKidDay; part?: string; drafting: boolean }

const HOW: Record<KidHow, string> = { hard: 'Fresh start', help: 'With help', own: 'On their own' }
const GROUPS = [['hidden', 'You hid these'], ['due', 'Still due'], ['soon', 'Due later'], ['task', 'To-dos'], ['routine', 'Routines nobody has checked off lately']] as const

export function MagicSheet({ of, people, now, today, ymd, minutes, itemOf, notesFor, actionsFor, away, onBringBack, onHide, onPair, onSelect, onToggleDone, onHabit, onSay, kidOf, joinOf, onPlan, onSaid, onClose: shut }: {
  of: SheetOf
  people: readonly Person[]
  now: Date
  today: string
  ymd: string
  minutes: ReadonlyMap<string, number>
  itemOf: (id: string | undefined) => TimelineItem | undefined
  /** Prepared lines about this thing. */
  notesFor: (key: string) => readonly string[]
  actionsFor?: (item: TimelineItem) => ReactNode
  away: readonly AwayRow[]
  onBringBack: (row: AwayRow) => void
  /** Off this person's timeline, one tap from coming back. */
  onHide?: (items: readonly TimelineItem[], title: string) => void
  onPair?: (kind: PairKind, pair: Pair) => void
  onSelect: (id: string) => void
  onToggleDone?: (item: TimelineItem) => void
  /** Keep a learned idea on the day, or stop suggesting it. */
  onHabit: (habit: Habit, what: 'keep' | 'stop') => Promise<boolean>
  onSay: (words: string) => void
  kidOf: (id: string) => KidLane | undefined
  /** Who can be put on it or taken off; absent when that isn't done here. */
  joinOf: (m: Moment) => { always: boolean; set: (who: number, on: boolean) => string | null } | undefined
  /** Change a kid's plan by hand, at this part. */
  onPlan: (kidId: string, part?: string) => void
  /** Say it went in, after this closes. */
  onSaid: (words: string) => void
  onClose: () => void
}) {
  // Typed changes aren't lost to a stray tap outside.
  const [dirty, setDirty] = useState(false)
  const [asking, setAsking] = useState(false)
  const onClose = () => (dirty && !asking ? setAsking(true) : shut())
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    box.current?.querySelector<HTMLElement>('.mgd-close')?.focus({ preventScroll: true })
    return () => { if (before?.isConnected) before.focus({ preventScroll: true }) }
  }, [])
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const run = async (job: Promise<boolean> | undefined, then?: () => void) => {
    if (!job || saving) return
    setSaving(true); setFailed(false)
    const ok = await job.catch(() => false)
    setSaving(false); setFailed(!ok)
    if (ok) then?.()
  }
  const [refused, setRefused] = useState<string | null>(null)
  const say = (words: string) => { onClose(); onSay(words) }

  const learned = (h: Habit) => <>
    <p className="mgd-eyebrow"><Star aria-hidden="true" />Symphony’s idea</p>
    <h2 id="mgd-heading">{h.title}</h2>
    <p>{h.why}</p>
    <div className="mgd-do">
      <button type="button" className="is-main" disabled={saving} onClick={() => void run(onHabit(h, 'keep'), onClose)}><Check aria-hidden="true" />{saving ? 'Adding…' : 'Put it on today'}</button>
      <button type="button" disabled={saving} onClick={() => void run(onHabit(h, 'stop'), onClose)}>Stop suggesting this</button>
    </div>
  </>

  const hide = (items: readonly TimelineItem[], title: string) => onHide && items.length > 0 && <button type="button" onClick={() => { onClose(); onHide(items, title) }}><EyeOff aria-hidden="true" />Hide from timeline</button>

  const controls = (item: TimelineItem | undefined, title: string, loose: boolean, pair?: ReactNode, also?: TimelineItem) => <>
    <div className="mgd-do">
      {item && onToggleDone && item.type !== 'event' && item.type !== 'routine-collection' && <button type="button" className="is-main" onClick={() => { onToggleDone(item); if (also && also.completed === item.completed) onToggleDone(also); onClose() }}><Check aria-hidden="true" />{item.completed ? 'Not done after all' : 'Done'}</button>}
      <button type="button" onClick={() => say(loose ? `Find a good time for “${title}”` : `About “${title}”: what should I know, and does the time still work?`)}>{loose ? <Clock aria-hidden="true" /> : <MessageCircle aria-hidden="true" />}{loose ? 'Find a time' : 'Talk about it'}</button>
      {item && <button type="button" onClick={() => { onClose(); onSelect(item.id) }}><ArrowUpRight aria-hidden="true" />Everything about it</button>}
      {pair}
      {item && hide([item], title)}
    </div>
    {item && actionsFor && <div className="mgd-controls">{actionsFor(item)}</div>}
  </>

  /** Two that look alike, and the other way round. */
  const pairing = ({ card: { standsFor, maybe } }: Moment) => onPair && (standsFor
    ? <button type="button" onClick={() => { onClose(); onPair('apart', standsFor) }}><Split aria-hidden="true" />Keep both</button>
    : maybe && <button type="button" onClick={() => { onClose(); onPair('same', maybe) }}><Merge aria-hidden="true" />Same thing, show one</button>)

  const notes = (key: string) => { const lines = notesFor(key); return lines.length > 0 && <section className="mgd-notes" aria-label="Prepared for you"><h3><Sparkles aria-hidden="true" />Prepared for you</h3><ul>{lines.map((l) => <li key={l}>{l}</li>)}</ul></section> }

  const goals = (m: Moment) => m.parts.filter((p) => p.card.detail || p.block.earns).map((p) => {
    const lane = kidOf(p.kidId), mark = lane?.plan.marks[p.block.id]
    const can = p.block.earns && !!lane?.kid.mark && isOpenToMark(lane.kid.plan, p.block.id, ymd, today, now)
    return <section key={p.card.key} className="mgd-goal" aria-label={`${p.name}, ${formatTimeLong(p.card.start)}`}>
      <p><b>{p.name}</b> <span>{formatTimeLong(p.card.start)}{p.card.hasEnd && ` to ${formatTimeLong(p.card.end)}`}</span></p>
      {p.card.title.toLowerCase() !== m.card.title.toLowerCase() && <p>{p.card.title}</p>}
      {p.card.detail && <p>{p.card.detail}</p>}
      {p.block.earns && p.block.prize && <p className="mgd-prize">{mark ? 'And' : 'Plus'}: {p.block.prize}</p>}
      {can ? <div role="group" aria-label={`How did ${p.name} do?`}>{marksFor(p.block).map((n) => <button key={n} type="button" aria-pressed={mark === n} disabled={saving} onClick={() => void run(lane!.kid.mark!(p.block.id, mark === n ? null : n))}><span>{HOW[howOf(p.block, n)]}</span><b>{n ? `+${n}` : '0'} min</b></button>)}</div>
        : p.block.earns && <p className="mgd-credit"><TvMinimal aria-hidden="true" />{mark === undefined ? `Up to ${worthOf(p.block)} min` : `${mark} min earned`}</p>}
      {mark === undefined && lane?.kid.save && ymd >= today && <button type="button" className="mgd-goal-edit" onClick={() => onPlan(p.kidId, p.block.id)}><Pencil aria-hidden="true" />Change the goal or prize</button>}
    </section>
  })

  let body: ReactNode
  if (of.kind === 'away') {
    body = <>
      <h2 id="mgd-heading">Put away</h2>
      <p>Nothing here is deleted. Bring back whatever you want to see again.</p>
      {GROUPS.map(([kind, title]) => { const rows = away.filter((a) => a.kind === kind); return rows.length > 0 && <section key={kind} className="mgd-rows" aria-label={title}><h3>{title}</h3><ul>{rows.map((a) => <li key={a.id}>
        <button type="button" onClick={() => { onClose(); onSelect(a.id) }}>{a.title}{a.note && <small>{a.note}</small>}</button>
        <button type="button" aria-label={`${kind === 'routine' ? `${a.note ? 'Show on timeline' : 'Show as a lantern'}:` : 'Bring back'} ${a.title}`} onClick={() => onBringBack(a)}>{kind === 'routine' ? <><Eye aria-hidden="true" />{a.note ? 'Show on timeline' : 'Show as a lantern'}</> : <><Undo2 aria-hidden="true" />Bring back</>}</button>
      </li>)}</ul></section> })}
    </>
  } else if (of.kind === 'prep') body = <div className="mgd-prep"><h2 id="mgd-heading" className="sr-only">Prepared for you</h2>{of.card}</div>
  else if (of.kind === 'plan') body = <KidPlanEdit kid={of.kid} ymd={ymd} today={today} now={now} at={of.part} drafting={of.drafting} onDirty={setDirty} onDone={(said) => { shut(); onSaid(said) }} />
  else if (of.kind === 'lantern') {
    const { lantern: l } = of
    body = l.learned ? learned(l.learned) : <>
      <p className="mgd-eyebrow"><Clock aria-hidden="true" />{l.note ?? 'Any time'}{l.secret && ' · Only you'}</p>
      <h2 id="mgd-heading">{l.title}</h2>
      {l.tag && <p>{l.tag}. Not saved yet.</p>}
      {notes(l.key)}
      {controls(itemOf(l.itemId), l.title, true)}
    </>
  } else {
    const m = of.moment
    if (!m) body = <><h2 id="mgd-heading">This moved</h2><p>It isn’t on the day anymore.</p></>
    else if (m.learned) body = learned(m.learned)
    else {
      const who = m.who.length === people.length && people.length > 1 ? 'Everyone' : m.who.map((i) => people[i]?.name).filter(Boolean).join(' and ')
      const item = m.steps ? undefined : itemOf(m.card.itemId)
      // A list of steps: each one is checked off on its own.
      const list = item?.collectionSteps?.flatMap((s) => s.doses.map((d, n) => ({ id: d.id, title: s.doses.length > 1 ? `${s.name} (${n + 1})` : s.name, done: d.completed }))) ?? []
      const kids = [...new Map(m.parts.map((p) => [p.kidId, p.name]))].filter(([id]) => minutes.has(id) && m.parts.some((p) => p.kidId === id && p.block.earns))
      const join = joinOf(m)
      body = <>
        <Art title={m.title} />
        <p className="mgd-eyebrow"><Clock aria-hidden="true" />{formatTimeLong(m.start)}{m.card.hasEnd && ` to ${formatTimeLong(m.end)}`} · {who}</p>
        <h2 id="mgd-heading">{m.steps ? m.title : m.card.title}</h2>
        {m.card.tag && m.card.tone && <p className={`mgd-flag is-${m.card.tone}`}>{m.card.tag}{m.card.tone === 'changed' && '. Not saved yet.'}</p>}
        {m.card.detail.replace(/^Until [^·]+(· )?/, '') && !m.parts.length && <p>{m.card.detail.replace(/^Until [^·]+(· )?/, '')}</p>}
        {m.screen && <p>{m.card.detail}</p>}
        {m.card.standsFor && <p className="mgd-counts"><Merge aria-hidden="true" />Counts as your routine “{m.card.standsFor.routine}”.</p>}
        {m.steps && <ul className="mgd-steps">{m.steps.map((s) => { const i = itemOf(s.itemId); return <li key={`${s.itemId}${s.start.getTime()}`}><button type="button" aria-pressed={s.done} disabled={!i || !onToggleDone} onClick={() => i && onToggleDone?.(i)}><span className="mgd-tick2">{s.done && <Check aria-hidden="true" />}</span>{s.title}{!m.twins && <small>{formatTimeLong(s.start)}</small>}</button></li> })}</ul>}
        {list.length > 0 && <ul className="mgd-steps">{list.map((s) => <li key={s.id}><button type="button" aria-pressed={s.done} disabled={!onToggleDone} onClick={() => onToggleDone?.({ ...item!, id: s.id, type: 'routine', title: s.title, completed: s.done })}><span className="mgd-tick2">{s.done && <Check aria-hidden="true" />}</span>{s.title}</button></li>)}</ul>}
        {join && people.length > 1 && <div className="mgd-who" role="group" aria-label={`Who is on ${m.card.title}`}>
          {people.map((p, i) => <button key={p.id} type="button" aria-pressed={m.who.includes(i)} onClick={() => setRefused(join.set(i, !m.who.includes(i)))}>{m.who.includes(i) && <Check aria-hidden="true" />}{p.name}</button>)}
          {join.always && <small>This repeats. It changes every time.</small>}
          {refused && <small role="alert">{refused}</small>}
        </div>}
        {notes(m.key)}
        {goals(m)}
        {kids.length > 0 && <p className="mgd-tally" role="status"><TvMinimal aria-hidden="true" />{kids.map(([id, name]) => <span key={id}>{name}’s screen time <b>{minutes.get(id)} min</b></span>)}</p>}
        {m.steps ? <div className="mgd-do">{hide(m.steps.flatMap((s) => itemOf(s.itemId) ?? []), m.title)}</div> : controls(item, m.card.title, false, pairing(m), itemOf(m.card.standsFor?.itemId))}
      </>
    }
  }

  return <div className="mgd-shade" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    onKeyDown={(e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      if (e.key !== 'Tab') return
      const all = [...box.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input, select, textarea') ?? []]
      if (e.shiftKey && document.activeElement === all[0]) { e.preventDefault(); all.at(-1)?.focus() }
      else if (!e.shiftKey && document.activeElement === all.at(-1)) { e.preventDefault(); all[0]?.focus() }
    }}>
    <section ref={box} className={`mgd-sheet is-${of.kind}`} role="dialog" aria-modal="true" aria-labelledby="mgd-heading">
      <button type="button" className="mgd-close" aria-label="Close" onClick={onClose}><X aria-hidden="true" /></button>
      {body}
      {asking && dirty && <div className="mgd-asking" role="alert"><p>Your changes aren’t saved.</p><div className="mgd-do"><button type="button" onClick={() => setAsking(false)}>Keep changing</button><button type="button" onClick={shut}>Drop them</button></div></div>}
      {failed && <p className="mgd-error" role="alert">That didn’t save. Check the connection and try again.</p>}
    </section>
  </div>
}
