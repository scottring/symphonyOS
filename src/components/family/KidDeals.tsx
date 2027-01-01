// Deals with a kid, from a grown-up's phone (Scott, 2027-01-01): say one or
// pick one, change the words, and it goes to the kid's tablet to agree to.
// Later, one tap says how it went. What's said is drawn as a draft and waits
// for Save, as on the day. Presentational: KidDayPage reads and writes.

import { useState, type FormEvent } from 'react'
import { ArrowUp, Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { DictationMicButton } from '@/components/common/DictationMicButton'
import { addDays } from '@/lib/kids/kidDay'
import {
  DEAL_SHAPES, MAX_PROMISES, OUTCOMES, OUTCOME_NAMES, WORTHS, again, blankDeal, canClose, dealFromTalk, dealMinutes, dealProblem, fromShape, reusable, tidyDeal,
  type DealDraft, type DealOutcome, type KidDeal,
} from '@/lib/kids/kidDeals'
import type { KidDayTalkTurn } from './KidDayPlanner'

const NOT_SAVED = 'That didn’t save. Check the connection and try again.'

export interface KidDealsProps {
  name: string
  today: string
  /** Every deal of the last while, newest first. */
  deals: KidDeal[]
  onSave: (draft: DealDraft) => Promise<boolean>
  onAgree: (deal: KidDeal) => Promise<boolean>
  onClose: (id: string, outcome: DealOutcome | null) => Promise<boolean>
  onRemove: (id: string) => Promise<boolean>
  /** One turn with Symphony: the raw deal it drew, or null. */
  onTalk: (talk: KidDayTalkTurn[], draft: DealDraft | null) => Promise<unknown>
}

const whenName = (day: string, today: string) => (day === today ? 'Today' : day === addDays(today, 1) ? 'Tomorrow' : day === addDays(today, -1) ? 'Yesterday'
  : new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }))

/** One tap for how it went; the same tap again takes it back. */
export function DealOutcomes({ deal, busy, onPick }: { deal: KidDeal; busy: boolean; onPick: (o: DealOutcome | null) => void }) {
  return (
    <div className="kd-outcomes" role="group" aria-label={`How did “${deal.title}” go?`}>
      {OUTCOMES.map((o) => (
        <button key={o} type="button" aria-pressed={deal.outcome === o} disabled={busy} onClick={() => onPick(deal.outcome === o ? null : o)}>
          {OUTCOME_NAMES[o]}<span>{o === 'not' ? 'Fresh start' : `${dealMinutes(deal, o)} min`}</span>
        </button>
      ))}
    </div>
  )
}

export function KidDeals({ name, today, deals, onSave, onAgree, onClose, onRemove, onTalk }: KidDealsProps) {
  const [draft, setDraft] = useState<DealDraft | null>(null)
  const [busy, setBusy] = useState<'save' | 'talk' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [talk, setTalk] = useState<KidDayTalkTurn[]>([])
  const [words, setWords] = useState('')
  const [removing, setRemoving] = useState<string | null>(null)
  const yesterday = addDays(today, -1)
  const current = deals.filter((d) => !d.outcome || d.day >= yesterday).sort((a, b) => a.day.localeCompare(b.day))
  // One still open isn't offered again beside itself.
  const openNow = new Set(current.filter((d) => !d.outcome).map((d) => d.title.toLowerCase()))
  const earlier = reusable(deals).filter((d) => !openNow.has(d.title.toLowerCase()))
  const lastSaid = talk.filter((t) => t.role === 'assistant').at(-1)

  const open = (d: DealDraft | null) => { setDraft(d); setTalk([]); setProblem(null); setRemoving(null) }
  const change = (patch: Partial<DealDraft>) => { if (draft) { setDraft({ ...draft, ...patch }); setProblem(null) } }
  const run = async (work: () => Promise<boolean>) => {
    if (busy) return false
    setBusy('save'); setProblem(null)
    const ok = await work().catch(() => false)
    setBusy(null)
    if (!ok) setProblem(NOT_SAVED)
    return ok
  }
  const save = async () => {
    if (!draft) return
    const wrong = dealProblem(draft)
    if (wrong) { setProblem(wrong); return }
    if (await run(() => onSave(tidyDeal(draft)))) open(null)
  }
  const say = async (e: FormEvent) => {
    e.preventDefault()
    const said = words.trim()
    if (!said || busy) return
    const turns: KidDayTalkTurn[] = [...talk, { role: 'user', content: said }]
    setTalk(turns); setWords(''); setBusy('talk'); setProblem(null)
    const drawn = dealFromTalk(await onTalk(turns, draft).catch(() => null), draft, today)
    setBusy(null)
    if (!drawn) { setTalk(talk); setWords(said); setProblem('That didn’t go through. Nothing has changed; try saying it again.'); return }
    setTalk([...turns, { role: 'assistant', content: drawn.reply }])
    setDraft(drawn.draft)
  }

  return (
    <div className="kd">
      {draft ? (
        <section className="kd-deal is-draft" aria-label={draft.id ? 'Change the deal' : 'New deal'}>
          <label>Name<input type="text" maxLength={80} placeholder="Staying up late" value={draft.title} onChange={(e) => change({ title: e.target.value })} /></label>
          <fieldset>
            <legend>What {name} does</legend>
            {draft.promises.map((p, i) => (
              <div key={i} className="kd-promise">
                <input type="text" aria-label={`Promise ${i + 1}`} maxLength={140} placeholder="I stay in my bed until morning." value={p} onChange={(e) => change({ promises: draft.promises.map((x, j) => (j === i ? e.target.value : x)) })} />
                {draft.promises.length > 1 && <button type="button" aria-label={`Remove promise ${i + 1}`} onClick={() => change({ promises: draft.promises.filter((_, j) => j !== i) })}><Trash2 size={18} aria-hidden="true" /></button>}
              </div>
            ))}
            {draft.promises.length < MAX_PROMISES && <button type="button" className="kd-add" onClick={() => change({ promises: [...draft.promises, ''] })}><Plus size={18} aria-hidden="true" />Add another</button>}
          </fieldset>
          <label>Always OK<span>Doing this never breaks the deal.</span><textarea rows={3} maxLength={240} value={draft.alwaysOk} onChange={(e) => change({ alwaysOk: e.target.value })} /></label>
          <fieldset>
            <legend>Worth</legend>
            <div className="kd-days" role="group" aria-label="Minutes of screen time">
              {WORTHS.map((w) => <button key={w} type="button" aria-pressed={draft.worth === w} onClick={() => change({ worth: w })}>{w} min</button>)}
            </div>
          </fieldset>
          <div className="kd-pair">
            <label>For<select value={draft.day} onChange={(e) => change({ day: e.target.value, earnsFor: draft.earnsFor === draft.day ? e.target.value : addDays(e.target.value, 1) })}>
              {[...new Set([draft.day, today, addDays(today, 1)])].sort().map((d) => <option key={d} value={d}>{whenName(d, today)}</option>)}
            </select></label>
            <label>Minutes are for<select value={draft.earnsFor === draft.day ? 'same' : 'next'} onChange={(e) => change({ earnsFor: e.target.value === 'same' ? draft.day : addDays(draft.day, 1) })}>
              <option value="same">the same day</option><option value="next">the next day</option>
            </select></label>
          </div>
        </section>
      ) : (
        <>
          {current.length > 0 && (
            <ul className="kd-deals" aria-label="Deals now">
              {current.map((d) => (
                <li key={d.id} className="kd-deal">
                  <p className="kd-deal-when">{whenName(d.day, today)} · {d.worth} min</p>
                  <h2>{d.title}</h2>
                  <ul>{d.promises.map((p, i) => <li key={i}>{p}</li>)}</ul>
                  {d.alwaysOk && <p className="kd-ok"><b>Always OK</b> {d.alwaysOk}</p>}
                  {!d.outcome && (d.agreed
                    ? <p className="kd-agreed"><Check size={18} aria-hidden="true" />{name} agreed</p>
                    : <p className="kd-waiting">On {name}’s tablet to agree to. <button type="button" disabled={!!busy} onClick={() => void run(() => onAgree(d))}>Agreed out loud</button></p>)}
                  {canClose(d, today) && (d.agreed || d.day < today) && <DealOutcomes deal={d} busy={!!busy} onPick={(o) => void run(() => onClose(d.id, o))} />}
                  {!d.outcome && (removing === d.id ? (
                    <div className="kd-deal-foot"><span>Remove this deal?</span><button type="button" disabled={!!busy} onClick={() => void run(() => onRemove(d.id)).then(() => setRemoving(null))}>Remove</button><button type="button" onClick={() => setRemoving(null)}>Keep it</button></div>
                  ) : (
                    <div className="kd-deal-foot">
                      <button type="button" disabled={!!busy} onClick={() => open({ id: d.id, day: d.day, title: d.title, promises: d.promises, alwaysOk: d.alwaysOk, worth: WORTHS.find((w) => w === d.worth) ?? 20, earnsFor: d.earnsFor })}><Pencil size={16} aria-hidden="true" />Change</button>
                      <button type="button" disabled={!!busy} onClick={() => setRemoving(d.id)}>Remove</button>
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          )}
          <section className="kd-start" aria-label="Make a deal">
            <h2>{current.length > 0 ? 'Make another deal' : `Make a deal with ${name}`}</h2>
            {earlier.map((d) => <button key={d.id} type="button" onClick={() => open(again(d, today))}><b>{d.title}, again</b><span>{whenName(d.day, today)}: {d.outcome && OUTCOME_NAMES[d.outcome].toLowerCase()}</span></button>)}
            {DEAL_SHAPES.filter((s) => !openNow.has(s.title.toLowerCase()) && !earlier.some((d) => d.title === s.title)).map((s) => <button key={s.title} type="button" onClick={() => open(fromShape(s, today))}><b>{s.title}</b><span>{s.hint}</span></button>)}
            <button type="button" onClick={() => open(blankDeal(today))}><b>Something else</b><span>Write your own.</span></button>
          </section>
        </>
      )}

      <footer className="kd-foot">
        <div aria-live="polite">{busy === 'talk' ? <p>Thinking…</p> : draft && lastSaid && <p>{lastSaid.content}</p>}</div>
        {problem && <p className="kd-problem" role="alert">{problem}</p>}
        {draft && (
          <div className="kd-actions">
            <button type="button" className="is-main" disabled={!!busy} onClick={() => void save()}>{busy === 'save' ? 'Saving…' : draft.id ? 'Save changes' : `Send to ${name}’s tablet`}</button>
            <button type="button" disabled={!!busy} onClick={() => open(null)}>{draft.id ? 'Drop changes' : 'Never mind'}</button>
          </div>
        )}
        <form onSubmit={(e) => void say(e)}>
          <label htmlFor="kd-say-deal" className="sr-only">Tell Symphony the deal</label>
          <textarea id="kd-say-deal" rows={1} value={words} placeholder={draft ? 'Make it worth 40' : 'Up until 10, then stays in bed'} onChange={(e) => setWords(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void say(e) } }} />
          <DictationMicButton className="kd-mic" title="Speak" onTranscript={(t) => setWords((w) => (w ? `${w} ${t}` : t))} />
          <button type="submit" className="kd-send" aria-label="Send" disabled={!words.trim() || !!busy}><ArrowUp size={20} aria-hidden="true" /></button>
        </form>
      </footer>
    </div>
  )
}
