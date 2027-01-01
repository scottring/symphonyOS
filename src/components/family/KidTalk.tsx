// Talking a kid's day through with Symphony (Scott, 2027-01-01): tap once, then
// just talk. Answers come as text; what Symphony draws waits below them until
// the parent says yes or taps. Presentational: KidDayPage asks and saves.

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUp, Mic, Square } from 'lucide-react'
import { inPhoneApp, useHandsFree } from '@/hooks/useHandsFree'
import { addDays, blockClock, changedBlocks, sortBlocks } from '@/lib/kids/kidDay'
import { OUTCOME_NAMES } from '@/lib/kids/kidDeals'
import { NO_DRAFT, applyTalk, isEmpty, savedDraft, type TalkDraft, type TalkSaved, type TalkTurn } from '@/lib/kids/kidTalk'

export interface KidTalkProps {
  name: string
  now: Date
  saved: TalkSaved
  /** One turn with Symphony: its raw answer, or null. */
  onAsk: (talk: TalkTurn[], draft: TalkDraft) => Promise<unknown>
  /** What couldn't be saved comes back. */
  onSave: (draft: TalkDraft) => Promise<TalkDraft>
}

const EXAMPLES = { morning: ['Help me plan today.', 'He’s up early and already asking for screens.'], day: ['He did great at lunch.', 'We’re running half an hour late.', 'He’s melting down.'], evening: ['Here’s how today went.', 'We need a deal for tonight.'] }
/** A whole new day takes about 20 seconds; past this, say so rather than think forever. */
export const ASK_MS = 60_000
const FAILED = 'That didn’t go through. Nothing changed; say it again or tap Send.'

export function KidTalk({ name, now, saved, onAsk, onSave }: KidTalkProps) {
  const [talk, setTalk] = useState<TalkTurn[]>([])
  const [draft, setDraft] = useState<TalkDraft>(NO_DRAFT)
  const [busy, setBusy] = useState<'ask' | 'save' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [words, setWords] = useState('')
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
  const send = (e: FormEvent) => { e.preventDefault(); const said = words.trim(); if (!said) return; setWords(''); void ask(said) }

  // The newest words at the top, so the answer is read before what it drew.
  useEffect(() => { if (talk.length > 0) turns.current?.lastElementChild?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }) }, [talk, busy])

  const h = now.getHours()
  const waiting = !isEmpty(draft)
  const forTablet = Object.keys(draft.days).length > 0 || !!draft.deal
  const micNote = mic.problem === 'blocked' ? `The microphone is off for Symphony. Allow it in ${inPhoneApp() ? 'Settings, Apps, Symphony' : 'the browser’s settings for this site'}, or type.`
    : mic.problem === 'failed' ? 'The microphone stopped. Tap to try again, or type.' : mic.problem === 'idle' ? 'Stopped listening after a few quiet minutes.' : null

  return (
    <div className="kd kd-talk">
      {talk.length === 0 && (
        <section className="kd-hello">
          <h2>{h < 11 ? 'How’s the morning?' : h < 17 ? 'How’s it going?' : 'How did today go?'}</h2>
          <p>{mic.supported ? 'Tap the microphone once and talk. Pause when you’re done.' : 'Type it, or use the microphone on your keyboard.'} {`Symphony already knows ${name}’s plan, deals and your calendar.`}</p>
          <ul aria-label="Things to say">{EXAMPLES[h < 11 ? 'morning' : h < 17 ? 'day' : 'evening'].map((x) => <li key={x}><button type="button" disabled={!!busy} onClick={() => void ask(x)}>{x}</button></li>)}</ul>
        </section>
      )}
      <ol ref={turns} className="kd-turns" aria-label="Conversation" aria-live="polite">
        {talk.map((t, i) => (
          <li key={i} className={t.role === 'user' ? 'is-you' : undefined}>
            <span className="sr-only">{t.role === 'user' ? 'You: ' : 'Symphony: '}</span>{t.content}
            {t.say && <blockquote><b>Say to {name}</b>{t.say}</blockquote>}
          </li>
        ))}
        {busy === 'ask' && <li className="kd-quiet">Thinking…</li>}
      </ol>

      {waiting && (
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
                    <li key={b.id}>
                      <span className="kd-time">{blockClock(b.start)}</span>
                      <span className="kd-what"><b>{b.what}</b>{b.goal && <span>{b.goal}</span>}
                        {b.id in d.marks ? <em>{d.marks[b.id]} minutes</em> : b.earns && <em>Can earn minutes</em>}</span>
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

      <footer className="kd-foot">
        {(problem ?? micNote) && <p className="kd-problem" role="alert">{problem ?? micNote}</p>}
        {waiting && (
          <div className="kd-actions">
            <button type="button" className="is-main" disabled={!!busy} onClick={() => void tapSave()}>{busy === 'save' ? 'Saving…' : forTablet ? `Yes, put it on ${name}’s tablet` : 'Save this'}</button>
            <button type="button" disabled={!!busy} onClick={() => { keep(at.current.talk, NO_DRAFT); setProblem(null) }}>Never mind</button>
          </div>
        )}
        {mic.listening && <p className="kd-live" aria-live="off">{mic.live || (busy ? 'Still listening' : 'Listening')}</p>}
        <div className="kd-say">
          {mic.supported && <button type="button" className="kd-bigmic" aria-pressed={mic.listening} aria-label={mic.listening ? 'Stop listening' : 'Start talking'} onClick={() => (mic.listening ? mic.stop() : mic.start())}>{mic.listening ? <Square size={22} aria-hidden="true" /> : <Mic size={28} aria-hidden="true" />}</button>}
          <form onSubmit={send}>
            <label htmlFor="kd-talk-say" className="sr-only">Or type to Symphony</label>
            <textarea id="kd-talk-say" rows={1} value={words} placeholder="Or type" onChange={(e) => setWords(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e) }} />
            <button type="submit" className="kd-send" aria-label="Send" disabled={!words.trim() || !!busy}><ArrowUp size={20} aria-hidden="true" /></button>
          </form>
        </div>
      </footer>
    </div>
  )
}
