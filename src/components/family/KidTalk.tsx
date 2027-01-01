// Talking a kid's day through with Symphony (Scott, 2027-01-01): tap once, then
// just talk. It sits under the day itself: what Symphony draws takes the day's
// place until the parent says yes or taps, and words to say to the kid take the
// whole screen. Presentational: KidDayPage asks and saves.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowUp, Mic, Square } from 'lucide-react'
import { inPhoneApp, useHandsFree } from '@/hooks/useHandsFree'
import { addDays, blockClock, changedBlocks, sortBlocks, type KidDayBlock, type KidDayDraft } from '@/lib/kids/kidDay'
import { OUTCOME_NAMES } from '@/lib/kids/kidDeals'
import { partRoom } from '@/lib/kids/kidPicture'
import { NO_DRAFT, applyTalk, isEmpty, savedDraft, type TalkDraft, type TalkSaved, type TalkTurn } from '@/lib/kids/kidTalk'
import { KidPicture } from './KidPicture'

export interface KidTalkProps {
  name: string
  /** The kid's bedroom in the painted house. */
  room: string
  now: Date
  saved: TalkSaved
  /** One turn with Symphony: its raw answer, or null. */
  onAsk: (talk: TalkTurn[], draft: TalkDraft) => Promise<unknown>
  /** What couldn't be saved comes back. */
  onSave: (draft: TalkDraft) => Promise<TalkDraft>
  /** The day is being changed by hand, or another part is open: no talking. */
  away?: boolean
  /** How many changes wait to be saved, and whether Symphony is answering. */
  onState?: (waiting: number, busy: boolean) => void
  /** The day as it is now. */
  children?: ReactNode
}

const EXAMPLES = { morning: ['Help me plan today.', 'He’s up early and already asking for screens.'], day: ['He did great at lunch.', 'We’re running half an hour late.', 'He’s melting down.'], evening: ['Here’s how today went.', 'We need a deal for tonight.'] }
/** A whole new day takes about 20 seconds; past this, say so rather than think forever. */
export const ASK_MS = 60_000
const FAILED = 'That didn’t go through. Nothing changed; say it again or tap Send.'

/** What is different about a part Symphony drew. */
function tagFor(b: KidDayBlock, was: KidDayDraft | null, d: KidDayDraft): string {
  const old = was?.blocks.find((x) => x.id === b.id)
  if (b.id in d.marks && d.marks[b.id] !== was?.marks[b.id]) return `${d.marks[b.id]} minutes`
  if (old && old.start !== b.start) return `Was ${blockClock(old.start)}`
  return was && !old ? 'New' : b.earns ? 'Can earn minutes' : old ? 'Changed' : ''
}

export function KidTalk({ name, room, now, saved, onAsk, onSave, away = false, onState, children }: KidTalkProps) {
  const [talk, setTalk] = useState<TalkTurn[]>([])
  const [draft, setDraft] = useState<TalkDraft>(NO_DRAFT)
  const [busy, setBusy] = useState<'ask' | 'save' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [words, setWords] = useState('')
  const [calm, setCalm] = useState<TalkTurn | null>(null)
  // A turn outlives the render it began in, and speech keeps arriving meanwhile.
  const at = useRef({ talk, draft, saved, busy: false, queue: '' })
  useEffect(() => { at.current.saved = saved })
  const turns = useRef<HTMLOListElement>(null)

  const keep = (t: TalkTurn[], d: TalkDraft) => { at.current.talk = t; at.current.draft = d; setTalk(t); setDraft(d) }

  const save = async () => {
    setBusy('save')
    const left = await onSave(at.current.draft)
    const ok = isEmpty(left), seen = Object.keys(at.current.draft.days).length > 0 || !!at.current.draft.deal
    keep(ok ? [...at.current.talk, { role: 'assistant', content: seen ? `Saved. It’s on ${name}’s tablet.` : 'Saved.' }] : at.current.talk, left)
    setProblem(ok ? null : 'That didn’t all save. What’s still here hasn’t been saved; try again.')
  }

  const ask = async (said: string) => {
    if (at.current.busy) { at.current.queue = `${at.current.queue} ${said}`.trim(); return }
    at.current.busy = true
    setBusy('ask'); setProblem(null)
    const before = at.current.talk
    keep([...before, { role: 'user', content: said }], at.current.draft)
    let timer: ReturnType<typeof setTimeout> | undefined
    const raw = await Promise.race([onAsk(at.current.talk, at.current.draft).catch(() => null), new Promise<null>((r) => { timer = setTimeout(() => r(null), ASK_MS) })])
    clearTimeout(timer)
    const got = applyTalk(raw, at.current.draft, at.current.saved)
    if (!got) { keep(before, at.current.draft); setWords((w) => (w ? `${said} ${w}` : said)); setProblem(FAILED) }
    else {
      // Saving says so itself, and only once it has.
      keep(got.save ? at.current.talk : [...at.current.talk, got.turn], got.draft)
      if (got.save) await save()
    }
    at.current.busy = false
    setBusy(null)
    const next = at.current.queue
    at.current.queue = ''
    if (next) void ask(next)
  }
  const tapSave = async () => { if (at.current.busy) return; at.current.busy = true; await save(); at.current.busy = false; setBusy(null); const next = at.current.queue; at.current.queue = ''; if (next) void ask(next) }

  const mic = useHandsFree((said) => void ask(said))
  const { listening, stop } = mic
  useEffect(() => { if (away && listening) stop() }, [away, listening, stop])
  const send = (e: FormEvent) => { e.preventDefault(); const said = words.trim(); if (!said) return; setWords(''); void ask(said) }

  // The newest words at the top of their own box, and the page back at its top,
  // where what was drawn or what to say is.
  useEffect(() => {
    const box = turns.current, last = box?.lastElementChild as HTMLElement | null
    if (talk.length === 0 || !box || !last) return
    box.scrollTop = last.offsetTop - box.offsetTop
    box.closest('.kd-page')?.scrollIntoView?.({ block: 'start' })
  }, [talk, busy])

  const h = now.getHours()
  const waiting = !isEmpty(draft)
  const count = Object.entries(draft.days).reduce((n, [ymd, d]) => { const was = savedDraft(saved, ymd); return n + (was ? Math.max(1, changedBlocks(was, d).size + was.blocks.filter((b) => !d.blocks.some((x) => x.id === b.id)).length) : 1) }, 0) + (draft.deal ? 1 : 0) + Object.keys(draft.outcomes).length + (draft.note ? 1 : 0)
  useEffect(() => { onState?.(count, !!busy) }, [count, busy, onState])
  // The newest words for the kid fill the screen until they're put away, or the next answer comes.
  const answer = talk.filter((t) => t.role === 'assistant').at(-1)
  const hard = answer?.say && answer !== calm ? answer : null
  const forTablet = Object.keys(draft.days).length > 0 || !!draft.deal
  const micNote = mic.problem === 'blocked' ? `The microphone is off for Symphony. Allow it in ${inPhoneApp() ? 'Settings, Apps, Symphony' : 'the browser’s settings for this site'}, or type.`
    : mic.problem === 'failed' ? 'The microphone stopped. Tap to try again, or type.' : mic.problem === 'idle' ? 'Stopped listening after a few quiet minutes.' : null

  return (
    <div className={`kd kd-talk${hard ? ' is-hard' : ''}`}>
      <div className="kd-main">
        {hard && (
          <section className="kd-hard" aria-label={`Say to ${name}`} aria-live="polite">
            <KidPicture room={room} />
            <div>
              <p className="kd-for">Say to {name}</p>
              <h2>{hard.say}</h2>
              <p>{hard.content}</p>
              <button type="button" onClick={() => setCalm(hard)}>{waiting ? 'See the changes' : 'Back to the day'}</button>
            </div>
          </section>
        )}
      {waiting && !hard && (
        <section className="kd-drawn" aria-label="Not saved yet">
          {Object.entries(draft.days).sort().map(([ymd, d]) => {
            const was = savedDraft(saved, ymd), changed = was ? changedBlocks(was, d) : new Set<string>()
            const same = was ? d.blocks.length - changed.size : 0
            const gone = was ? was.blocks.filter((b) => !d.blocks.some((x) => x.id === b.id)) : []
            return (
              <div key={ymd}>
                <h2>{was ? 'Changes for ' : 'Plan for '}{ymd === saved.today ? 'today' : 'tomorrow'}</h2>
                <ol className="kd-rows">
                  {sortBlocks(d.blocks).filter((b) => !was || changed.has(b.id)).map((b) => (
                    <li key={b.id} className={was ? 'is-changed' : undefined}>
                      <KidPicture room={partRoom(b.what, room)} />
                      <div className="kd-words">
                        <span className="kd-time">{blockClock(b.start)}</span>
                        <span className="kd-what"><b>{b.what}</b>{b.goal && <span>{b.goal}</span>}<em>{tagFor(b, was, d)}</em></span>
                      </div>
                    </li>
                  ))}
                </ol>
                {same > 0 && <p className="kd-quiet">{same === 1 ? 'The other part stays' : `The other ${same} parts stay`} the same.</p>}
                {gone.length > 0 && <p className="kd-quiet">Taken out: {gone.map((b) => b.what).join(', ')}</p>}
                {d.tomorrow && d.tomorrow !== was?.tomorrow && <p className="kd-quiet"><b>{ymd === saved.today ? 'Tomorrow' : 'The day after'}</b> {d.tomorrow}</p>}
              </div>
            )
          })}
          {draft.deal && (
            <div className="kd-deal">
              <p className="kd-deal-when">Deal for {draft.deal.day === saved.today ? 'today' : 'tomorrow'}</p>
              <h2>{draft.deal.title}</h2>
              <ul>{draft.deal.promises.map((p) => <li key={p}>{p}</li>)}</ul>
              {draft.deal.alwaysOk && <p className="kd-ok"><b>Always OK</b> {draft.deal.alwaysOk}</p>}
              <p><b>{draft.deal.worth} minutes</b> of screen time for {draft.deal.earnsFor === saved.today ? 'today' : draft.deal.earnsFor === addDays(saved.today, 1) ? 'tomorrow' : 'the day after'}</p>
            </div>
          )}
          {Object.entries(draft.outcomes).map(([id, o]) => <p key={id}><b>{saved.deals.find((d) => d.id === id)?.title}</b> {OUTCOME_NAMES[o]}</p>)}
          {draft.note && <p><b>To remember</b> {draft.note}</p>}
        </section>
      )}

        <div hidden={waiting || !!hard}>{children}</div>
      </div>

      <footer className="kd-foot kd-dock" hidden={away}>
        {talk.length === 0 && (
          <div className="kd-hello">
            <ul aria-label="Things to say">{EXAMPLES[h < 11 ? 'morning' : h < 17 ? 'day' : 'evening'].map((x) => <li key={x}><button type="button" disabled={!!busy} onClick={() => void ask(x)}>{x}</button></li>)}</ul>
            {!mic.supported && <p className="kd-quiet">To talk, use the microphone on your keyboard.</p>}
          </div>
        )}
      <ol ref={turns} className="kd-turns" aria-label="Conversation" aria-live="polite">
        {talk.map((t, i) => !(hard && (t === hard || i < talk.indexOf(hard) - 1)) && (
          <li key={i} className={t.role === 'user' ? 'is-you' : undefined}>
            <span className="sr-only">{t.role === 'user' ? 'You: ' : 'Symphony: '}</span>{t.content}
            {t.say && <blockquote><b>Say to {name}</b>{t.say}</blockquote>}
          </li>
        ))}
        {busy === 'ask' && <li className="kd-quiet">Thinking…</li>}
      </ol>

        {(problem ?? micNote) && <p className="kd-problem" role="alert">{problem ?? micNote}</p>}
        {waiting && !hard && (
          <div className="kd-actions">
            <button type="button" className="is-main" disabled={!!busy} onClick={() => void tapSave()}>{busy === 'save' ? 'Saving…' : forTablet ? `Yes, put it on ${name}’s tablet` : 'Save this'}</button>
            <button type="button" disabled={!!busy} onClick={() => { keep(at.current.talk, NO_DRAFT); setProblem(null) }}>Never mind</button>
          </div>
        )}
        {mic.listening && mic.live && <p className="kd-live" aria-live="off">{mic.live}</p>}
        <div className="kd-say">
          {mic.supported && <button type="button" className="kd-bigmic" aria-pressed={mic.listening} aria-label={mic.listening ? 'Stop listening' : 'Start talking'} onClick={() => (mic.listening ? mic.stop() : mic.start())}>{mic.listening ? <Square size={22} aria-hidden="true" /> : <Mic size={28} aria-hidden="true" />}</button>}
          <form onSubmit={send}>
            <label htmlFor="kd-talk-say" className="sr-only">Or type to Symphony</label>
            <textarea id="kd-talk-say" rows={1} value={words} placeholder={mic.listening ? 'Listening…' : 'Or type'} onChange={(e) => setWords(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e) }} />
            <button type="submit" className="kd-send" aria-label="Send" disabled={!words.trim() || !!busy}><ArrowUp size={20} aria-hidden="true" /></button>
          </form>
        </div>
      </footer>
    </div>
  )
}
