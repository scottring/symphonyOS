// src/components/today-picture/LiveDay.tsx
//
// Talking through a day (Scott, 2026-12-31, from the approved mockup): the
// day drawn as pictures on the left, the conversation on the right, and the
// pictures move as the draft changes. Nothing is saved until Save.

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowUp, Check, ChevronLeft, ChevronRight, Eye, Lightbulb, Mic, Sparkles, Square, Undo2, X } from 'lucide-react'
import type { TimelineItem } from '@/types/timeline'
import { useCanvasActivity } from '@/contexts/CanvasActivityContext'
import type { LiveTalk } from '@/contexts/LiveTalkContext'
import { takenBack, toApply, type ChangeSet } from '@/lib/canvas/changeCard'
import { addTimes, buildLiveDay } from '@/lib/today/liveDay'
import { draftAdd, forPeople } from '@/lib/today/joinIn'
import { awayIn } from '@/lib/today/putAway'
import { shortTitle } from '@/lib/today/shortTitle'
import type { Moment } from '@/lib/today/magicDay'
import { buildStretch, isWeekend, lengthOf, shiftYmd, stretchFrom, stretchWords, weekendOf, type SavedDay, type Stretch } from '@/lib/today/stretch'
import { ideasIn, sayTo, type LiveKidDay } from '@/lib/today/liveKids'
import { saidRain } from '@/lib/today/magicTimeline'
import { readPlain, type PlainThing } from '@/lib/today/plainEntry'
import { routineIdOfRow } from '@/components/schedule/todayPreview'
import { localYmd } from '@/lib/cadence/config'
import { useHandsFree } from '@/hooks/useHandsFree'
import { ChatMessage } from '@/components/chat/ChatMessage'
import { MagicDay } from './MagicDay'
import { useMagicDay, type MagicInput } from './useMagicDay'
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
  /** The family, what they do and what was prepared: what the day is drawn from (useMagicDay.ts). */
  magic?: MagicInput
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
  /** Put these people, and only these, on a saved thing. It saves at once. */
  onPeople?: (item: TimelineItem, ids: string[], said: string) => void
  /** Tick something off, or untick it. It saves at once; it isn't part of the draft. */
  onToggleDone?: (item: TimelineItem) => void
  onDateChange: (date: Date) => void
  onClose: () => void
  talk: LiveTalk
}

const STARTERS = ['What does the day look like?', 'Help me fit something in', 'What can wait?']
const WEEKEND_STARTERS = ['What’s already planned?', 'Give me one idea for the open time', 'Keep one evening quiet']
const LONGER_STARTERS = ['What’s already planned?', 'We’re going away', 'What needs doing before then?']
const QUOTE = 190
/** A reply as one plain line: no marks, lists or web addresses. */
const plainWords = (s: string) => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, '').replace(/^\s*(?:(?:#{1,6}|>|[-*•]|\d{1,2}[.)])\s+)+/gm, '').replace(/[*_`]{1,3}/g, '').replace(/\s+/g, ' ').trim()
const NONE: readonly SavedDay[] = []
const shift = (d: Date, by: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + by)

const NO_KIDS: readonly LiveKidDay[] = []

/** What is on the day, as the plain-entry reader names it (plainEntry.ts). Steps, meals from the plan and
 *  routine sets stay with Symphony. `kid`: someone with an hour-by-hour day is on it. */
function plainThings(items: readonly TimelineItem[], kid: (item: TimelineItem) => boolean): PlainThing[] {
  return items.flatMap((i): PlainThing[] => {
    const at = { title: i.title, start: i.startTime, end: i.endTime, ...(kid(i) ? { kid: true } : {}) }
    if (i.type === 'task') return i.isSubtask ? [] : [{ kind: 'task', id: i.id.replace(/^task-/, ''), ...at, ...(i.originalTask?.updatedAt ? { seen: i.originalTask.updatedAt.toISOString() } : {}) }]
    if (i.type === 'event') {
      const e = i.originalEvent, calendarId = e?.calendar_id ?? e?.calendarId
      return e?.google_event_id && `event-${e.google_event_id}` === i.id ? [{ kind: 'event', id: e.google_event_id, ...at, ...(i.allDay ? { allDay: true } : {}), ...(calendarId ? { calendarId } : {}) }] : []
    }
    const id = i.type === 'routine' ? routineIdOfRow(i.id) : null
    return id ? [{ kind: 'routine', id, ...at }] : []
  })
}
const NO_OPS: ChangeSet['ops'] = []

/** With a kid's day on screen, what parents say in the middle of one. */
function dayStarters(kids: readonly LiveKidDay[], isToday: boolean): string[] {
  const on = kids.find((k) => k.plan)
  if (!on) return kids.length ? [...STARTERS.slice(0, 2), `Plan ${kids.map((k) => k.name).join(' and ')}’s day too`] : STARTERS
  return isToday ? ['We’re running half an hour late', 'A friend is coming over', `Make ${on.name} a deal about stopping screens`] : ['What does the day look like?', 'A friend is coming over', `Make ${on.name} a deal about stopping screens`]
}

export function LiveDay({ viewedDate, isToday, items, todo, dinner, calendarNote, magic, whoOf, actionsFor, kids = NO_KIDS, several, onRange, onSelect, onPeople, onToggleDone, onDateChange, onClose, talk }: LiveDayProps) {
  const { changeSet, setChangeSet, approveChangeSet, dismissChangeSet, undo, receipt } = useCanvasActivity()

  // Each version of the draft, so Undo steps back one change at a time.
  const [drafts, setDrafts] = useState<ChangeSet[]>([])
  const top = drafts.at(-1)
  if (!changeSet && drafts.length) setDrafts([])
  else if (changeSet && top?.key !== changeSet.key) setDrafts([...drafts, changeSet])
  // The page moves as soon as a change is worked out, before the words about it.
  const seen: ChangeSet | null = talk.arriving ?? changeSet
  const earlier = drafts.at(-1)?.key === seen?.key ? drafts.at(-2) : top

  const before = useMemo(() => addTimes(earlier ?? null), [earlier])
  const drawn = useMagicDay({ viewedDate, isToday, items, todo, ops: seen?.ops ?? NO_OPS, magic, kids, whoOf })
  const day = useMemo(() => buildLiveDay({ day: viewedDate, items: drawn.items, todo: drawn.todo, set: seen, whoOf, before, said: drawn.said, today: localYmd(new Date()) }), [viewedDate, drawn.items, drawn.todo, drawn.said, seen, whoOf, before])
  const stretch = several?.stretch
  const savedDays = several?.saved ?? NONE
  const today = localYmd(new Date())
  const view = useMemo(() => (stretch ? buildStretch({ stretch, saved: savedDays, set: seen, whoOf, before, today }) : null), [stretch, savedDays, seen, whoOf, before, today])
  const wasView = useMemo(() => (stretch && seen ? buildStretch({ stretch, saved: savedDays, set: earlier ?? null, whoOf, today }) : null), [stretch, savedDays, seen, earlier, whoOf, today])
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

  const saving = changeSet?.state === 'saving'
  const stuck = changeSet?.state === 'partial' && !changeSet.recoverable
  const saved = !changeSet && receipt?.source === 'manual' && receipt.state === 'saved' && !receipt.undone
  const canSave = !!changeSet && !saving && !stuck && !talk.busy && toApply(changeSet.ops).length > 0
  const state = saving ? 'Saving…' : changeSet?.state === 'partial' ? 'Partly saved' : changeSet ? 'Not saved yet' : saved ? 'Saved' : 'As planned now'

  // A note never reaches the kid; a day or a deal does.
  const forTablet = [...new Set((changeSet?.ops ?? []).flatMap((o) => (o.kid && o.kid.kind !== 'note' ? [`${o.kid.kidName}’s`] : [])))]

  const stepBack = () => {
    if (!changeSet) { void undo(); return }
    setDrafts(drafts.slice(0, -1))
    if (earlier) setChangeSet(earlier, takenBack(changeSet, earlier))
    else dismissChangeSet()
  }

  const shown = drawn.page(day), sheet = drawn.sheet(day, { actionsFor, onSelect, onToggleDone })
  // A line pulled onto a card, or off it: the draft's new thing waits with the
  // draft, and a saved one saves.
  const setPeople = (m: Moment, ids: string[], words: string) => {
    const add = changeSet && draftAdd(m, changeSet.ops), item = sheet.itemOf(m.card.itemId)
    if (add) setChangeSet({ ...changeSet, key: `${changeSet.key}~${drafts.length}`, ops: changeSet.ops.map((o) => (o === add ? forPeople(o, ids, shown.people) : o)) })
    else if (item) onPeople?.(item, ids, words)
  }

  const scroller = useRef<HTMLElement>(null)
  /** The first card this draft changed, to bring into view. */
  const hot = useRef<HTMLElement | null>(null)

  // Bring what just changed into view.
  const draftKey = seen?.key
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
  // A plain entry ("Park walk 8am", "push dinner to 7") is read here, with no AI: the draft changes at
  // once and the words stay in the talk. Anything else goes to Symphony as before.
  const [free, setFree] = useState<{ text: string; reply: string; key?: string } | null>(null)
  const say = (text: string) => {
    const entry = text.trim()
    if (!entry || talk.busy || saving) return
    setWords('')
    const planned = kids.filter((k) => k.plan?.day === firstDay).map((k) => k.id)
    const read = talk.plain && !stretch && !stuck && firstDay >= today ? readPlain(entry, {
      ymd: firstDay, ops: changeSet?.ops ?? NO_OPS, kidPlan: planned.length > 0, ...(isToday ? { now: new Date() } : {}),
      things: plainThings([...drawn.items, ...drawn.todo], (i) => !!whoOf?.(i).some((id) => planned.includes(id))),
      everyone: magic?.members.length ? shown.people.map((p) => ({ id: p.id, name: p.name })) : [], names: shown.people.map((p) => p.name).filter((n) => n !== 'You'),
    }) : null
    if (!read) { setFree(null); talk.send(entry); return }
    const key = `plain-${drafts.length}-${Date.now()}`
    if (read.ops.length) setChangeSet({ key, title: changeSet?.title ?? 'Changes to the day', ops: read.ops, ...(changeSet?.weekStart ? { weekStart: changeSet.weekStart } : {}) })
    else dismissChangeSet()
    setFree({ text: entry, reply: read.say, ...(read.ops.length ? { key } : {}) })
    talk.plain!(entry, read.say)
  }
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
  // "Ask Symphony instead": what was read here comes back off the draft, then Symphony hears the same words.
  const again = useRef<string | null>(null)
  const readHere = !!free && !talk.busy && said.at(-1)?.role === 'assistant' && said.at(-1)?.content === free.reply
  const askInstead = () => {
    if (!free || talk.busy || saving) return
    setFree(null)
    if (changeSet && changeSet.key === free.key) { again.current = free.text; stepBack() } else talk.send(free.text)
  }
  const heldKey = changeSet?.key
  useEffect(() => { const text = again.current; if (text) { again.current = null; send(text) } }, [heldKey, send])
  // The reply already says why (the day's AI limit): saying it again won't help.
  const refused = !!talk.error && said.at(-1)?.content === talk.error
  // Words for a hard minute, large, until put away or the next answer. Not
  // ones already there when the page opened: that minute is over.
  const answer = said.filter((m) => m.role === 'assistant').at(-1)
  const [putAway, setPutAway] = useState(answer?.id)
  const words4kid = answer && answer.id !== putAway ? sayTo(answer.content) : null
  // Once a draft is kept or taken back, the words about it ("it's on the
  // draft") are out of date: the page says what happened until the next answer.
  const standing = changeSet ? 'draft' : saved ? `saved-${receipt.key}` : 'none'
  const [settled, setSettled] = useState<{ standing: string; after?: string | null }>({ standing, after: null })
  if (settled.standing !== standing) setSettled({ standing, after: answer?.id })
  const outdated = !changeSet && !!answer && settled.after === answer.id
  const talkBox = useRef<HTMLDivElement>(null)
  useEffect(() => { talkBox.current?.scrollTo?.({ top: talkBox.current.scrollHeight }) }, [said.length, talk.busy])

  const trouble = refused ? `Nothing has changed.${changeSet ? ' What you drew is still here, and you can keep it.' : ''}` : 'That didn’t go through. Nothing has changed; try saying it again.'
  const [reading, setReading] = useState(false)
  const range = onRange && <RangeSwitch mode={mode} from={stretch?.from} to={stretch?.to} locked={!!changeSet}
            onDay={() => onRange({ day: firstDay })} onWeekend={() => onRange(weekendOf(firstDay, today))} onLonger={() => onRange({ from: firstDay, to: shiftYmd(firstDay, 6) })}
            onDates={(from, to) => { const next = stretchFrom(from, to) ?? (from !== stretch?.from && stretchFrom(from, shiftYmd(from, lengthOf(stretch!) - 1))); if (next) onRange(next) }} />
  const beside = <>
          {kidNotes.map((k) => <section key={k.key} className="ld-loose ld-kidnote" aria-label={k.title}>
            <h2>{k.title}</h2>
            <ul>{k.lines.map((l) => <li key={l}>{l}</li>)}</ul>
            {k.hidden && <p>Only for you. They never see this.</p>}
          </section>)}
          {also.length > 0 && <section className="ld-loose" aria-label="Also changing">
            <h2>Also changing</h2>
            <ul>{also.map((a) => <li key={a.key} className="is-changed"><span>{a.title}</span><span className="ld-tag">{a.where}</span></li>)}</ul>
          </section>}
  </>
  const spoken = <div className="ld-words" ref={talkBox} aria-live="polite">
          {said.length === 0 && !talk.busy && <div className="ld-start">
            <p>{mode === 'day' ? 'Tell me about the day. It changes' : mode === 'weekend' ? 'Tell me what you’d like the weekend to be. It changes' : 'Tell me about these days: a trip, a break, or just time off. They change'} as we talk, and nothing is saved until you say so.</p>
            {(mode === 'day' ? dayStarters(kids, firstDay === today) : mode === 'weekend' ? WEEKEND_STARTERS : LONGER_STARTERS).map((s) => <button key={s} type="button" onClick={() => say(s)}>{s}</button>)}
          </div>}
          {said.map((m) => <ChatMessage key={m.id} message={m} onSourceClick={talk.onSourceClick} />)}
          {talk.busy && <p className="ld-wait" role="status">Thinking…</p>}
          {talk.error && !talk.busy && <p className="ld-error" role="alert">{trouble}</p>}
        </div>
  const toSay = words4kid && <section className="ld-sayto" aria-live="polite" aria-label={`Say to ${words4kid.name}`}>
          <p>Say to {words4kid.name}</p>
          <h2>{words4kid.words}</h2>
          <button type="button" onClick={() => setPutAway(answer!.id)}>Done</button>
        </section>

  if (!view) {
    const { ideas, rest: last } = ideasIn(said.at(-1)?.role === 'assistant' ? said.at(-1)!.content.trim() : '')
    const heard = said.filter((m) => m.role === 'user').at(-1)?.content.trim()
    const wait = talk.arriving ? 'Like this…' : 'One moment…'
    const quote = talk.busy ? (heard ? `“${heard}” ${wait}` : wait) : outdated ? (saved ? 'Saved.' : 'Taken back. What should we change?') : last ? plainWords(last) : ideas.length ? 'Tap the one you like, or say what to change.' : saved ? 'Saved.' : 'Tell me what’s on your mind. The day changes as we talk.'
    const long = quote.length > QUOTE
    // It spoke of a routine the timeline doesn't show: one tap shows it.
    const unseen = talk.busy || outdated || !answer ? [] : awayIn(answer.content, shown.away)
    return <div className="ld is-magic" data-testid="live-day">
      <main aria-label="The day">
        {toSay}
        <MagicDay key={firstDay} {...shown} date={viewedDate} ymd={firstDay} today={today} day={day} kids={kids} ops={seen?.ops ?? NO_OPS}
          note={calendarNote} kicker={[...(magic?.allDay ?? []), ...(dinner ? [`${dinner} for dinner`] : [])]} rain={saidRain(said.filter((m) => m.role === 'user').map((m) => m.content))}
          onSay={say} busy={talk.busy || saving}
          sheet={sheet} onPeople={onPeople && setPeople}
          nav={<><button type="button" onClick={onClose}><ChevronLeft aria-hidden="true" />Today page</button><span>
            <button type="button" onClick={() => page(-1)} disabled={!!changeSet} aria-label="Previous day"><ChevronLeft aria-hidden="true" /></button>
            <button type="button" onClick={() => page(1)} disabled={!!changeSet} aria-label="Next day"><ChevronRight aria-hidden="true" /></button></span></>}>
          <span className="sr-only" role="status">{state}</span>
          {(also.length > 0 || kidNotes.length > 0) && <details className="mgd-also"><summary>{changeSet ? 'What else changes' : 'More about this day'} ({also.length + kidNotes.length})</summary>{beside}</details>}
          {changeSet?.message && <p className="mgd-error" role="alert">{changeSet.message}</p>}
          <div className="mgd-reply">
            <p className="mgd-quote" aria-live="polite"><Sparkles aria-hidden="true" /><span>{long ? `${quote.slice(0, quote.lastIndexOf(' ', QUOTE))}…` : quote}</span></p>
            {readHere && <><span className="mgd-free">No AI used</span><button type="button" className="mgd-all" disabled={saving} onClick={askInstead}>Ask Symphony instead</button></>}
            {(long || said.length > 2) && <button type="button" className="mgd-all" onClick={() => setReading(true)}>{long ? 'Read it all' : 'Our talk'}</button>}
            {(changeSet || (saved && receipt?.undoable)) && <div className="mgd-actions">
              {changeSet && <button type="button" className="is-keep" disabled={!canSave} onClick={() => void approveChangeSet()}><Check aria-hidden="true" />{saving ? 'Saving…' : changeSet.recoverable ? 'Check save' : 'Keep it'}</button>}
              <button type="button" onClick={stepBack} disabled={saving || talk.busy}><Undo2 aria-hidden="true" />Undo</button>
              {drafts.length > 1 && <button type="button" onClick={dismissChangeSet} disabled={saving || talk.busy}>Start over</button>}
            </div>}
          </div>
          {unseen.length > 0 && <div className="mgd-actions">{unseen.map((a) => <button key={a.id} type="button" className="is-keep" onClick={() => sheet.onBringBack(a)}><Eye aria-hidden="true" />Show “{shortTitle(a.title)}” on the timeline</button>)}</div>}
          {ideas.length > 0 && !talk.busy && <ul className="mgd-ideas" aria-label="Ideas">{ideas.map((i) => <li key={i}><button type="button" disabled={saving} onClick={() => say(`Let’s do this one: ${i}`)}><Lightbulb aria-hidden="true" />{i}</button></li>)}</ul>}
          {talk.error && !talk.busy && <p className="mgd-error" role="alert">{trouble}</p>}
          {micNote && <p className="mgd-hint" role="status">{micNote}</p>}
          <form className="mgd-write" onSubmit={submit}>
            {mic.supported ? <button type="button" className="mgd-mic" aria-pressed={mic.listening} aria-label={mic.listening ? 'Stop listening' : 'Start talking'} onClick={() => (mic.listening ? mic.stop() : mic.start())}>{mic.listening ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}</button>
              : <DictationMicButton className="mgd-mic" title="Speak" onTranscript={(t) => setWords((w) => (w ? `${w} ${t}` : t))} />}
            <label htmlFor="ld-say" className="sr-only">Talk to Symphony</label>
            <input id="ld-say" value={mic.listening && mic.live ? mic.live : words} readOnly={mic.listening && !!mic.live} autoComplete="off" placeholder={mic.listening ? 'Listening. A pause sends it.' : 'What should we change?'} onChange={(e) => setWords(e.target.value)} />
            <button type="submit" className="mgd-send" disabled={!words.trim() || talk.busy || saving} aria-label="Send"><ArrowUp aria-hidden="true" /></button>
          </form>
          <div className="mgd-under">
            {changeSet && !saving && forTablet.length > 0 && <p className="mgd-hint">Keep it also puts {forTablet.join(' and ')} changes on their tablet.</p>}
            {said.length === 0 && !changeSet && dayStarters(kids, firstDay === today).slice(0, 2).map((s) => <button key={s} type="button" disabled={talk.busy} onClick={() => say(s)}>{s}</button>)}
            {onRange && !changeSet && <><button type="button" onClick={() => onRange(weekendOf(firstDay, today))}>Weekend</button><button type="button" onClick={() => onRange({ from: firstDay, to: shiftYmd(firstDay, 6) })}>Longer</button></>}
          </div>
        </MagicDay>
      </main>
      {reading && <div className="ld-reading" role="dialog" aria-modal="true" aria-label="Our talk" onKeyDown={(e) => { if (e.key === 'Escape') setReading(false) }} onClick={(e) => { if (e.target === e.currentTarget) setReading(false) }}>
        <section className="ld-talk"><header><h2>Our talk</h2><button type="button" onClick={talk.fresh} disabled={talk.busy}>New talk</button><button type="button" autoFocus aria-label="Close" onClick={() => setReading(false)}><X size={20} aria-hidden="true" /></button></header>{spoken}</section>
      </div>}
    </div>
  }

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
        {toSay}
        <div className="ld-body">
          {range}
          {calendarNote && <p className="ld-quiet">{calendarNote}</p>}
          {view && <StretchDays view={view} hot={changedDay} draft={seen?.key} onSelect={onSelect} onOpenDay={(d) => onRange?.({ day: localYmd(d) })} />}
          {beside}
        </div>
      </main>

      <aside className="ld-talk" aria-label="Conversation">
        <header><img src="/symphony-icon-192.png" alt="" /><h2>Symphony</h2>
          {said.length > 0 && <button type="button" onClick={talk.fresh} disabled={talk.busy}>New talk</button>}</header>
        {spoken}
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
