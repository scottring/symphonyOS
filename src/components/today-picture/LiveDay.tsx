// src/components/today-picture/LiveDay.tsx
//
// Talking through a day (Scott, 2026-12-31, from the approved mockup): the
// day drawn as pictures on the left, the conversation on the right, and the
// pictures move as the draft changes. Nothing is saved until Save.

import { TaskCheckbox } from '@/components/schedule/TaskCheckbox'
import { lateWords } from '@/lib/today/late'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowUp, ChevronLeft, ChevronRight, Mic, Square, X } from 'lucide-react'
import type { TimelineItem } from '@/types/timeline'
import { useCanvasActivity } from '@/contexts/CanvasActivityContext'
import type { LiveTalk } from '@/contexts/LiveTalkContext'
import { toApply, type ChangeSet } from '@/lib/canvas/changeCard'
import { addTimes, buildLiveDay } from '@/lib/today/liveDay'
import { buildStretch, isWeekend, lengthOf, shiftYmd, stretchFrom, stretchWords, weekendOf, type SavedDay, type Stretch } from '@/lib/today/stretch'
import { kidLine, sayTo, type LiveKidDay } from '@/lib/today/liveKids'
import { localYmd } from '@/lib/cadence/config'
import { useHandsFree } from '@/hooks/useHandsFree'
import { formatTimeLong } from '@/lib/timeUtils'
import { ChatMessage } from '@/components/chat/ChatMessage'
import { Card } from './LiveCards'
import { hotDay, RangeSwitch, StretchDays } from './StretchDays'
import { DictationMicButton } from '@/components/common/DictationMicButton'
import '@/styles/live-day.css'
import '@/styles/live-stretch.css'

export interface LiveDayProps {
  viewedDate: Date
  isToday: boolean
  items: readonly TimelineItem[]
  todo: readonly TimelineItem[]
  dinner?: string | null
  /** The calendar has not answered, so the day may be missing things. */
  calendarNote?: string | null
  /** What was prepared ahead for the day (DayPrepCard.tsx). */
  prep?: ReactNode
  whoOf?: (item: TimelineItem) => readonly string[]
  /** The controls on a card (CardActions.tsx). */
  actionsFor?: (item: TimelineItem) => ReactNode
  /** The kids, with their day as saved (useLiveKids). */
  kids?: readonly LiveKidDay[]
  /** Several days instead of one: a weekend, a trip (stretch.ts). */
  several?: { stretch: Stretch; saved: readonly SavedDay[] }
  /** Plan these days together, or one day again. Absent = one day only. */
  onRange?: (to: Stretch | { day: string }) => void
  onSelect: (id: string, ymd?: string) => void
  /** Tick something off, or untick it. It saves at once; it isn't part of the draft. */
  onToggleDone?: (item: TimelineItem) => void
  onDateChange: (date: Date) => void
  onClose: () => void
  talk: LiveTalk
}

const STARTERS = ['What does the day look like?', 'Help me fit something in', 'What can wait?']
const WEEKEND_STARTERS = ['What’s already planned?', 'Give me one idea for the open time', 'Keep one evening quiet']
const LONGER_STARTERS = ['What’s already planned?', 'We’re going away', 'What needs doing before then?']
const NONE: readonly SavedDay[] = []
const shift = (d: Date, by: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + by)

/** The day in three stretches: side by side where there is room. */
const PARTS = [['Morning', 0, 12], ['Afternoon', 12, 17], ['Evening', 17, 24]] as const
const NO_KIDS: readonly LiveKidDay[] = []

export function LiveDay({ viewedDate, isToday, items, todo, dinner, calendarNote, prep, whoOf, actionsFor, kids = NO_KIDS, several, onRange, onSelect, onToggleDone, onDateChange, onClose, talk }: LiveDayProps) {
  const { changeSet, setChangeSet, approveChangeSet, dismissChangeSet, undo, receipt } = useCanvasActivity()

  // Each version of the draft, so Undo steps back one change at a time.
  const [drafts, setDrafts] = useState<ChangeSet[]>([])
  const top = drafts.at(-1)
  if (!changeSet && drafts.length) setDrafts([])
  else if (changeSet && top?.key !== changeSet.key) setDrafts([...drafts, changeSet])
  const earlier = drafts.at(-1)?.key === changeSet?.key ? drafts.at(-2) : top

  const before = useMemo(() => addTimes(earlier ?? null), [earlier])
  const [allKids, setAllKids] = useState(false)
  const day = useMemo(() => buildLiveDay({ day: viewedDate, items, todo, set: changeSet, whoOf, before, kids, allKids, today: localYmd(new Date()) }), [viewedDate, items, todo, changeSet, whoOf, before, kids, allKids])
  const stretch = several?.stretch
  const savedDays = several?.saved ?? NONE
  const today = localYmd(new Date())
  const view = useMemo(() => (stretch ? buildStretch({ stretch, saved: savedDays, set: changeSet, whoOf, before, today }) : null), [stretch, savedDays, changeSet, whoOf, before, today])
  const wasView = useMemo(() => (stretch && changeSet ? buildStretch({ stretch, saved: savedDays, set: earlier ?? null, whoOf, today }) : null), [stretch, savedDays, changeSet, earlier, whoOf, today])
  const changedDay = view && wasView ? hotDay(view, wasView) : undefined
  const mode = !stretch ? 'day' : isWeekend(stretch) ? 'weekend' : 'longer'
  const names = stretch ? stretchWords(stretch, today) : null
  const noun = mode === 'day' ? 'day' : mode === 'weekend' ? 'weekend' : 'days'
  const page = (by: number) => {
    if (!stretch) { onDateChange(shift(viewedDate, by)); return }
    const days = by * (mode === 'weekend' ? 7 : lengthOf(stretch))
    // A weekend already begun starts today; the next one is whole.
    onRange?.(mode === 'weekend' ? { from: shiftYmd(stretch.to, days - 2), to: shiftYmd(stretch.to, days) } : { from: shiftYmd(stretch.from, days), to: shiftYmd(stretch.to, days) })
  }
  const firstDay = stretch?.from ?? localYmd(viewedDate)
  const also = view ? view.also : day.also
  const kidNotes = view ? view.kids : day.kids
  const planned = kids.flatMap((k) => (k.plan ? [{ name: k.name, line: kidLine(k.plan, isToday ? new Date() : null) }] : []))

  const byId = useMemo(() => new Map([...todo, ...items].map((i) => [i.id, i])), [todo, items])
  const lateOf = (id: string) => { const t = isToday ? byId.get(id)?.originalTask : undefined; return t && !t.completed ? lateWords(t, viewedDate) : null }
  // A ticked row keeps its place: a list that closes up puts the next row under the finger.
  const tick = (l: { itemId?: string; title: string; tag?: string }) => {
    const item = l.itemId && !l.tag ? byId.get(l.itemId) : undefined
    if (!onToggleDone || !item || (item.type !== 'task' && item.type !== 'routine')) return <span className="ld-tick" />
    return <span className="ld-tick"><TaskCheckbox shape="circle" completed={item.completed} onToggleComplete={() => onToggleDone(item)} onToggleWaiting={() => {}}
      label={`Mark ${l.title} ${item.completed ? 'not done' : 'done'}`} /></span>
  }
  const actions = (id: string | undefined, drafted: boolean) => {
    const item = id && !drafted ? byId.get(id) : undefined
    return item && actionsFor?.(item)
  }

  const saving = changeSet?.state === 'saving'
  const stuck = changeSet?.state === 'partial' && !changeSet.recoverable
  const saved = !changeSet && receipt?.source === 'manual' && receipt.state === 'saved'
  const canSave = !!changeSet && !saving && !stuck && !talk.busy && toApply(changeSet.ops).length > 0
  const state = saving ? 'Saving…' : changeSet?.state === 'partial' ? 'Partly saved' : changeSet ? 'Not saved yet' : saved ? 'Saved' : 'As planned now'

  // A note never reaches the kid; a day or a deal does.
  const forTablet = [...new Set((changeSet?.ops ?? []).flatMap((o) => (o.kid && o.kid.kind !== 'note' ? [`${o.kid.kidName}’s`] : [])))]

  const stepBack = () => {
    if (!changeSet) { void undo(); return }
    setDrafts(drafts.slice(0, -1))
    if (earlier) setChangeSet(earlier)
    else dismissChangeSet()
  }

  // Cards glide to their new places instead of jumping (the mockup's motion).
  const list = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLElement>(null)
  const places = useRef<{ day: string; at: Map<string, { top: number; left: number; words: string }> } | null>(null)
  /** The first card this draft changed, to bring into view. */
  const hot = useRef<HTMLElement | null>(null)
  const dayKey = viewedDate.toDateString()
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    const rows = [...el.querySelectorAll<HTMLElement>('.ld-row')]
    const at = new Map(rows.map((r) => [r.dataset.key ?? '', { top: r.offsetTop, left: r.offsetLeft, words: r.textContent ?? '' }]))
    const was = places.current
    places.current = { day: dayKey, at }
    hot.current = rows.find((r) => /is-(changed|clash)/.test(r.className) && was?.at.get(r.dataset.key ?? '')?.words !== r.textContent) ?? null
    const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!was || was.day !== dayKey || calm || !changeSet || typeof el.animate !== 'function') return
    for (const row of rows) {
      const old = was.at.get(row.dataset.key ?? '')
      if (old === undefined) row.animate([{ opacity: 0, transform: 'translateY(18px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 650, delay: 250, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' })
      else if (old.top !== row.offsetTop || old.left !== row.offsetLeft) row.animate([{ transform: `translate(${old.left - row.offsetLeft}px, ${old.top - row.offsetTop}px)` }, { transform: 'none' }], { duration: row.classList.contains('is-changed') ? 1000 : 750, easing: 'cubic-bezier(.3,.8,.2,1)' })
    }
  }, [day, dayKey, changeSet])

  // Bring what just changed into view.
  const draftKey = changeSet?.key
  useEffect(() => {
    if (!draftKey) return
    const box = scroller.current
    const card = hot.current ?? box?.querySelector<HTMLElement>(`[data-ymd="${changedDay}"] .is-changed`)
    if (!card || !box?.scrollTo) return
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const top = card.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    box.scrollTo({ top: Math.max(0, top - box.clientHeight / 2 + 60), behavior: calm ? 'auto' : 'smooth' })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per draft
  }, [draftKey])

  const [words, setWords] = useState('')
  const say = (text: string) => { if (text.trim() && !talk.busy && !saving) { talk.send(text.trim()); setWords('') } }
  // Hands-free: a pause sends; what's said while it thinks or saves goes next.
  const waiting = useRef('')
  const quiet = !talk.busy && !saving
  const { send } = talk
  const mic = useHandsFree((heard) => { if (quiet) send(heard); else waiting.current = `${waiting.current} ${heard}`.trim() })
  useEffect(() => { if (quiet && waiting.current) { const next = waiting.current; waiting.current = ''; send(next) } }, [quiet, send])
  const micNote = mic.problem === 'blocked' ? 'The microphone is off for Symphony. Allow it in the browser’s settings for this site, or type.'
    : mic.problem === 'failed' ? 'The microphone stopped. Tap to try again, or type.' : mic.problem === 'idle' ? 'Stopped listening after a few quiet minutes.' : null
  const submit = (e: FormEvent) => { e.preventDefault(); say(words) }
  const said = talk.messages.filter((m) => m.content.trim())
  // Words for a hard minute, large, until put away or the next answer. Not
  // ones already there when the page opened: that minute is over.
  const answer = said.filter((m) => m.role === 'assistant').at(-1)
  const [putAway, setPutAway] = useState(answer?.id)
  const words4kid = answer && answer.id !== putAway ? sayTo(answer.content) : null
  const talkBox = useRef<HTMLDivElement>(null)
  useEffect(() => { talkBox.current?.scrollTo?.({ top: talkBox.current.scrollHeight }) }, [said.length, talk.busy])

  return (
    <div className="ld" data-testid="live-day">
      <div className="ld-grid">
      <main className="ld-day" ref={scroller} aria-label={stretch ? 'The days' : 'The day'}>
        <header className="ld-hero">
          <img src="/town/in-park.jpg" alt="" />
          <div className="ld-hero-bar">
            <button type="button" onClick={onClose}><ChevronLeft size={20} aria-hidden="true" />Today page</button>
            <span>
              <button type="button" onClick={() => page(-1)} disabled={!!changeSet} aria-label={`Previous ${noun}`}><ChevronLeft size={20} aria-hidden="true" /></button>
              <button type="button" onClick={() => page(1)} disabled={!!changeSet} aria-label={`Next ${noun}`}><ChevronRight size={20} aria-hidden="true" /></button>
            </span>
          </div>
          <div className="ld-hero-words">
            <span>
              <p>{names?.dates ?? `${viewedDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}${isToday ? ' · Today' : ''}`}</p>
              <h1>{names?.title ?? viewedDate.toLocaleDateString('en-US', { weekday: 'long' })}</h1>
            </span>
            <span className={`ld-state${saved ? ' is-saved' : ''}`} role="status">{state}</span>
          </div>
        </header>
        {words4kid && <section className="ld-sayto" aria-live="polite" aria-label={`Say to ${words4kid.name}`}>
          <p>Say to {words4kid.name}</p>
          <h2>{words4kid.words}</h2>
          <button type="button" onClick={() => setPutAway(answer!.id)}>Done</button>
        </section>}
        <div className="ld-body">
          {onRange && <RangeSwitch mode={mode} from={stretch?.from} to={stretch?.to} locked={!!changeSet}
            onDay={() => onRange({ day: firstDay })} onWeekend={() => onRange(weekendOf(firstDay, today))} onLonger={() => onRange({ from: firstDay, to: shiftYmd(firstDay, 6) })}
            onDates={(from, to) => { const next = stretchFrom(from, to) ?? (from !== stretch?.from && stretchFrom(from, shiftYmd(from, lengthOf(stretch!) - 1))); if (next) onRange(next) }} />}
          {calendarNote && <p className="ld-quiet">{calendarNote}</p>}
          {view && <StretchDays view={view} hot={changedDay} draft={changeSet?.key} onSelect={onSelect} onOpenDay={(d) => onRange?.({ day: localYmd(d) })} />}
          {!view && <>
          {prep}
          {planned.length > 0 && <div className="ld-kids">
            <p>{planned.map((k) => <span key={k.name}><b>{k.name}’s day</b> {k.line}</span>)}</p>
            <button type="button" aria-pressed={allKids} onClick={() => setAllKids(!allKids)}>{allKids ? 'Hide' : 'Show'} {planned.length > 1 ? 'their days' : `${planned[0].name}’s day`}</button>
          </div>}
          {day.rows.length === 0 && !calendarNote && <p className="ld-quiet">Nothing has a time yet. The whole day is open.</p>}
          <div ref={list} className="ld-rows">
            {PARTS.map(([name, from, to]) => ({ name, rows: day.rows.filter((r) => r.start.getHours() >= from && r.start.getHours() < to) })).filter((p) => p.rows.length > 0).map((p) => <section key={p.name} aria-label={p.name}>
            <h2>{p.name}</h2>
            <ol>{p.rows.map((r) => r.kind === 'card'
              ? <Card key={r.key} card={r} actions={actions(r.itemId, r.drafted)} onSelect={onSelect} />
              : <li key={r.key} data-key={r.key} className="ld-row is-open"><span className="ld-time" /><span className="ld-gap">{day.rows.some((x) => x.kind === 'card' && x.kid) ? 'You’re open' : 'Open'} from {formatTimeLong(r.start)} to {formatTimeLong(r.end)}</span></li>)}</ol>
            </section>)}
          </div>
          {day.loose.length > 0 && <section className="ld-loose" aria-label="Any time">
            <h2>Any time</h2>
            <ul>{day.loose.map((l) => <li key={l.key} className={`${l.tag ? 'is-changed' : ''}${l.done ? ' is-done' : ''}`}>
              {onToggleDone && tick(l)}
              {l.itemId ? <button type="button" onClick={() => onSelect(l.itemId!)}><span className="ld-loose-name">{l.title}</span>{!l.tag && lateOf(l.itemId) && <small className="tp-late" style={{ display: 'block' }}>{lateOf(l.itemId)}</small>}</button> : <span>{l.title}</span>}
              {l.tag ? <span className="ld-tag">{l.tag}</span> : <div className="ld-side">{actions(l.itemId, false)}</div>}
            </li>)}</ul>
          </section>}
          </>}
          {kidNotes.map((k) => <section key={k.key} className="ld-loose ld-kidnote" aria-label={k.title}>
            <h2>{k.title}</h2>
            <ul>{k.lines.map((l) => <li key={l}>{l}</li>)}</ul>
            {k.hidden && <p>Only for you. They never see this.</p>}
          </section>)}
          {also.length > 0 && <section className="ld-loose" aria-label="Also changing">
            <h2>Also changing</h2>
            <ul>{also.map((a) => <li key={a.key} className="is-changed"><span>{a.title}</span><span className="ld-tag">{a.where}</span></li>)}</ul>
          </section>}
          {!view && dinner && <p className="ld-dinner"><b>Dinner</b> {dinner}</p>}
        </div>
      </main>

      <aside className="ld-talk" aria-label="Conversation">
        <header><img src="/symphony-icon-192.png" alt="" /><h2>Symphony</h2>
          {said.length > 0 && <button type="button" onClick={talk.fresh} disabled={talk.busy}>New talk</button>}</header>
        <div className="ld-words" ref={talkBox} aria-live="polite">
          {said.length === 0 && !talk.busy && <div className="ld-start">
            <p>{mode === 'day' ? 'Tell me about the day. It changes' : mode === 'weekend' ? 'Tell me what you’d like the weekend to be. It changes' : 'Tell me about these days: a trip, a break, or just time off. They change'} as we talk, and nothing is saved until you say so.</p>
            {(mode === 'day' ? STARTERS : mode === 'weekend' ? WEEKEND_STARTERS : LONGER_STARTERS).map((s) => <button key={s} type="button" onClick={() => say(s)}>{s}</button>)}
          </div>}
          {said.map((m) => <ChatMessage key={m.id} message={m} onSourceClick={talk.onSourceClick} />)}
          {talk.busy && <p className="ld-wait" role="status">Thinking…</p>}
          {talk.error && !talk.busy && <p className="ld-error" role="alert">That didn’t go through. Nothing has changed; try saying it again.</p>}
        </div>
        <footer>
          {changeSet?.message && <p className="ld-error" role="alert">{changeSet.message}</p>}
          {(changeSet || (saved && receipt?.undoable)) && <div className="ld-actions">
            {changeSet && <button type="button" className="ld-save" disabled={!canSave} onClick={() => void approveChangeSet()}>{saving ? 'Saving…' : changeSet.recoverable ? 'Check save' : `Save the ${noun}`}</button>}
            <button type="button" onClick={stepBack} disabled={saving || talk.busy}>Undo</button>
            {changeSet && <button type="button" onClick={dismissChangeSet} disabled={saving || talk.busy}><X size={16} aria-hidden="true" />Start over</button>}
          </div>}
          {changeSet && !saving && forTablet.length > 0 && <p className="ld-tablet">Save also puts {forTablet.join(' and ')} changes on their tablet, in the words shown.</p>}
          {micNote && <p className="ld-wait" role="status">{micNote}</p>}
          {mic.listening && mic.live && <p className="ld-live" aria-live="off">{mic.live}</p>}
          <form onSubmit={submit}>
            <label htmlFor="ld-say" className="sr-only">Talk to Symphony</label>
            <textarea id="ld-say" rows={2} value={words} placeholder={mic.listening ? 'Listening. A pause sends it.' : 'Say or type anything'} onChange={(e) => setWords(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); say(words) } }} />
            {mic.supported ? <button type="button" className="ld-mic" aria-pressed={mic.listening} aria-label={mic.listening ? 'Stop listening' : 'Start talking'} onClick={() => (mic.listening ? mic.stop() : mic.start())}>{mic.listening ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}</button>
            : <DictationMicButton className="ld-mic" title="Speak" onTranscript={(t) => setWords((w) => (w ? `${w} ${t}` : t))} />}
            <button type="submit" className="ld-send" disabled={!words.trim() || talk.busy || saving} aria-label="Send"><ArrowUp size={22} aria-hidden="true" /></button>
          </form>
        </footer>
      </aside>
      </div>
    </div>
  )
}
