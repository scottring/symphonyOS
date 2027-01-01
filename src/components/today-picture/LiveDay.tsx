// src/components/today-picture/LiveDay.tsx
//
// Talking through a day (Scott, 2026-12-31, from the approved mockup): the
// day drawn as pictures on the left, the conversation on the right, and the
// pictures move as the draft changes. Nothing is saved until Save.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowUp, ChevronLeft, ChevronRight, X } from 'lucide-react'
import type { TimelineItem } from '@/types/timeline'
import { useCanvasActivity } from '@/contexts/CanvasActivityContext'
import type { LiveTalk } from '@/contexts/LiveTalkContext'
import { toApply, type ChangeSet } from '@/lib/canvas/changeCard'
import { addTimes, buildLiveDay, type LiveCard } from '@/lib/today/liveDay'
import { roomCrop } from '@/lib/today/roomPicture'
import { formatTimeLong } from '@/lib/timeUtils'
import { ChatMessage } from '@/components/chat/ChatMessage'
import { DictationMicButton } from '@/components/common/DictationMicButton'
import '@/styles/live-day.css'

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
  onSelect: (id: string) => void
  onDateChange: (date: Date) => void
  onClose: () => void
  talk: LiveTalk
}

const STARTERS = ['What does the day look like?', 'Help me fit something in', 'What can wait?']
const shift = (d: Date, by: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + by)

function Picture({ room }: { room: string }) {
  const c = roomCrop(room)
  return <span className="ld-pic" aria-hidden="true">
    <img src={c.src} alt="" style={{ ['--w' as string]: `${100 / c.w}%`, transform: `translate(-${c.cx * 100}%, -${c.cy * 100}%)` }} />
  </span>
}

function Card({ card, actions, onSelect }: { card: LiveCard; actions?: ReactNode; onSelect: (id: string) => void }) {
  const words = <>
      <span className="ld-title">{card.title}</span>
      {card.detail && <span className="ld-detail">{card.detail}</span>}
      {card.tag && <span className="ld-tag">{card.tag}</span>}
  </>
  const cls = `ld-card${card.small ? ' is-small' : ''}`
  return <li data-key={card.key} className={`ld-row${card.tone ? ` is-${card.tone}` : ''}${card.done ? ' is-done' : ''}`}>
    <span className="ld-time">{formatTimeLong(card.start)}</span>
    <div className={cls}>
      {!card.small && <Picture room={card.room} />}
      <div className="ld-text">
        {card.itemId
          ? <button type="button" className="ld-open" onClick={() => onSelect(card.itemId!)}>{words}</button>
          : words}
        {actions}
      </div>
    </div>
  </li>
}

export function LiveDay({ viewedDate, isToday, items, todo, dinner, calendarNote, prep, whoOf, actionsFor, onSelect, onDateChange, onClose, talk }: LiveDayProps) {
  const { changeSet, setChangeSet, approveChangeSet, dismissChangeSet, undo, receipt } = useCanvasActivity()

  // Each version of the draft, so Undo steps back one change at a time.
  const [drafts, setDrafts] = useState<ChangeSet[]>([])
  const top = drafts.at(-1)
  if (!changeSet && drafts.length) setDrafts([])
  else if (changeSet && top?.key !== changeSet.key) setDrafts([...drafts, changeSet])
  const earlier = drafts.at(-1)?.key === changeSet?.key ? drafts.at(-2) : top

  const before = useMemo(() => addTimes(earlier ?? null), [earlier])
  const day = useMemo(() => buildLiveDay({ day: viewedDate, items, todo, set: changeSet, whoOf, before }), [viewedDate, items, todo, changeSet, whoOf, before])

  const byId = useMemo(() => new Map([...todo, ...items].map((i) => [i.id, i])), [todo, items])
  const actions = (id: string | undefined, drafted: boolean) => {
    const item = id && !drafted ? byId.get(id) : undefined
    return item && actionsFor?.(item)
  }

  const saving = changeSet?.state === 'saving'
  const stuck = changeSet?.state === 'partial' && !changeSet.recoverable
  const saved = !changeSet && receipt?.source === 'manual' && receipt.state === 'saved'
  const canSave = !!changeSet && !saving && !stuck && !talk.busy && toApply(changeSet.ops).length > 0
  const state = saving ? 'Saving…' : changeSet?.state === 'partial' ? 'Partly saved' : changeSet ? 'Not saved yet' : saved ? 'Saved' : 'As planned now'

  const stepBack = () => {
    if (!changeSet) { void undo(); return }
    setDrafts(drafts.slice(0, -1))
    if (earlier) setChangeSet(earlier)
    else dismissChangeSet()
  }

  // Cards glide to their new places instead of jumping (the mockup's motion).
  const list = useRef<HTMLOListElement>(null)
  const scroller = useRef<HTMLElement>(null)
  const places = useRef<{ day: string; at: Map<string, { top: number; words: string }> } | null>(null)
  /** The first card this draft changed, to bring into view. */
  const hot = useRef<HTMLElement | null>(null)
  const dayKey = viewedDate.toDateString()
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    const rows = [...el.children] as HTMLElement[]
    const at = new Map(rows.map((r) => [r.dataset.key ?? '', { top: r.offsetTop, words: r.textContent ?? '' }]))
    const was = places.current
    places.current = { day: dayKey, at }
    hot.current = rows.find((r) => /is-(changed|clash)/.test(r.className) && was?.at.get(r.dataset.key ?? '')?.words !== r.textContent) ?? null
    const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!was || was.day !== dayKey || calm || !changeSet || typeof el.animate !== 'function') return
    for (const row of rows) {
      const old = was.at.get(row.dataset.key ?? '')?.top
      if (old === undefined) row.animate([{ opacity: 0, transform: 'translateY(18px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 650, delay: 250, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' })
      else if (old !== row.offsetTop) row.animate([{ transform: `translateY(${old - row.offsetTop}px)` }, { transform: 'none' }], { duration: row.classList.contains('is-changed') ? 1000 : 750, easing: 'cubic-bezier(.3,.8,.2,1)' })
    }
  }, [day, dayKey, changeSet])

  // Bring what just changed into view.
  const draftKey = changeSet?.key
  useEffect(() => {
    if (!draftKey) return
    const box = scroller.current
    const card = hot.current
    if (!card || !box?.scrollTo) return
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    box.scrollTo({ top: Math.max(0, card.offsetTop + (list.current?.offsetTop ?? 0) - box.clientHeight / 2 + 60), behavior: calm ? 'auto' : 'smooth' })
  }, [draftKey])

  const [words, setWords] = useState('')
  const say = (text: string) => { if (text.trim() && !talk.busy && !saving) { talk.send(text.trim()); setWords('') } }
  const submit = (e: FormEvent) => { e.preventDefault(); say(words) }
  const said = talk.messages.filter((m) => m.content.trim())
  const talkBox = useRef<HTMLDivElement>(null)
  useEffect(() => { talkBox.current?.scrollTo?.({ top: talkBox.current.scrollHeight }) }, [said.length, talk.busy])

  return (
    <div className="ld" data-testid="live-day">
      <div className="ld-grid">
      <main className="ld-day" ref={scroller} aria-label="The day">
        <header className="ld-hero">
          <img src="/town/in-park.jpg" alt="" />
          <div className="ld-hero-bar">
            <button type="button" onClick={onClose}><ChevronLeft size={20} aria-hidden="true" />Today page</button>
            <span>
              <button type="button" onClick={() => onDateChange(shift(viewedDate, -1))} disabled={!!changeSet} aria-label="Previous day"><ChevronLeft size={20} aria-hidden="true" /></button>
              <button type="button" onClick={() => onDateChange(shift(viewedDate, 1))} disabled={!!changeSet} aria-label="Next day"><ChevronRight size={20} aria-hidden="true" /></button>
            </span>
          </div>
          <div className="ld-hero-words">
            <span>
              <p>{viewedDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}{isToday ? ' · Today' : ''}</p>
              <h1>{viewedDate.toLocaleDateString('en-US', { weekday: 'long' })}</h1>
            </span>
            <span className={`ld-state${saved ? ' is-saved' : ''}`} role="status">{state}</span>
          </div>
        </header>
        <div className="ld-body">
          {calendarNote && <p className="ld-quiet">{calendarNote}</p>}
          {prep}
          {day.rows.length === 0 && !calendarNote && <p className="ld-quiet">Nothing has a time yet. The whole day is open.</p>}
          <ol ref={list} className="ld-rows">
            {day.rows.map((r) => r.kind === 'card'
              ? <Card key={r.key} card={r} actions={actions(r.itemId, r.drafted)} onSelect={onSelect} />
              : <li key={r.key} data-key={r.key} className="ld-row is-open"><span className="ld-time" /><span className="ld-gap">Open from {formatTimeLong(r.start)} to {formatTimeLong(r.end)}</span></li>)}
          </ol>
          {day.loose.length > 0 && <section className="ld-loose" aria-label="Any time">
            <h2>Any time</h2>
            <ul>{day.loose.map((l) => <li key={l.key} className={`${l.tag ? 'is-changed' : ''}${l.done ? ' is-done' : ''}`}>
              {l.itemId ? <button type="button" onClick={() => onSelect(l.itemId!)}>{l.title}</button> : <span>{l.title}</span>}
              {l.tag ? <span className="ld-tag">{l.tag}</span> : <div className="ld-side">{actions(l.itemId, false)}</div>}
            </li>)}</ul>
          </section>}
          {day.also.length > 0 && <section className="ld-loose" aria-label="Also changing">
            <h2>Also changing</h2>
            <ul>{day.also.map((a) => <li key={a.key} className="is-changed"><span>{a.title}</span><span className="ld-tag">{a.where}</span></li>)}</ul>
          </section>}
          {dinner && <p className="ld-dinner"><b>Dinner</b> {dinner}</p>}
        </div>
      </main>

      <aside className="ld-talk" aria-label="Conversation">
        <header><img src="/symphony-icon-192.png" alt="" /><h2>Symphony</h2>
          {said.length > 0 && <button type="button" onClick={talk.fresh} disabled={talk.busy}>New talk</button>}</header>
        <div className="ld-words" ref={talkBox} aria-live="polite">
          {said.length === 0 && !talk.busy && <div className="ld-start">
            <p>Tell me about the day. It changes as we talk, and nothing is saved until you say so.</p>
            {STARTERS.map((s) => <button key={s} type="button" onClick={() => say(s)}>{s}</button>)}
          </div>}
          {said.map((m) => <ChatMessage key={m.id} message={m} onSourceClick={talk.onSourceClick} />)}
          {talk.busy && <p className="ld-wait" role="status">Thinking…</p>}
          {talk.error && !talk.busy && <p className="ld-error" role="alert">That didn’t go through. Your day is unchanged; try saying it again.</p>}
        </div>
        <footer>
          {changeSet?.message && <p className="ld-error" role="alert">{changeSet.message}</p>}
          {(changeSet || (saved && receipt?.undoable)) && <div className="ld-actions">
            {changeSet && <button type="button" className="ld-save" disabled={!canSave} onClick={() => void approveChangeSet()}>{saving ? 'Saving…' : changeSet.recoverable ? 'Check save' : 'Save the day'}</button>}
            <button type="button" onClick={stepBack} disabled={saving || talk.busy}>Undo</button>
            {changeSet && <button type="button" onClick={dismissChangeSet} disabled={saving || talk.busy}><X size={16} aria-hidden="true" />Start over</button>}
          </div>}
          <form onSubmit={submit}>
            <label htmlFor="ld-say" className="sr-only">Talk to Symphony</label>
            <textarea id="ld-say" rows={2} value={words} placeholder="Say or type anything" onChange={(e) => setWords(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); say(words) } }} />
            <DictationMicButton className="ld-mic" title="Speak" onTranscript={(t) => setWords((w) => (w ? `${w} ${t}` : t))} />
            <button type="submit" className="ld-send" disabled={!words.trim() || talk.busy || saving} aria-label="Send"><ArrowUp size={22} aria-hidden="true" /></button>
          </form>
        </footer>
      </aside>
      </div>
    </div>
  )
}
