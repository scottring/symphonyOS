// A kid's day, from a grown-up's phone (Scott, 2026-12-31): start one from a
// saved shape, mark each hour 0, 10 or 20, and change it by saying so. As on
// Today, what's said is drawn at once and waits for Save; marking an hour
// saves straight away. Presentational: KidDayPage reads and writes.

import { useMemo, useState, type FormEvent } from 'react'
import { ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { DictationMicButton } from '@/components/common/DictationMicButton'
import {
  DAY_CAP, MARKS, MARK_MEANING, addDays, blockClock, changedBlocks, copyBlocks, dayAt, draftFromTalk, earnedOn, hhmm, newBlockId, planProblem, sortBlocks,
  starterBlocks, type KidDay, type KidDayBlock, type KidDayDraft, type KidDayKind, type KidMark,
} from '@/lib/kids/kidDay'
import '@/styles/kid-day.css'

export interface KidDayTalkTurn { role: 'user' | 'assistant'; content: string }

export interface KidDayPlannerProps {
  name: string
  today: string
  now: Date
  /** The day on screen: today or tomorrow. */
  day: string
  onDay: (day: string) => void
  /** Saved for that day, or null. */
  saved: KidDay | null
  /** The newest earlier day, to start another like it. */
  last: KidDay | null
  /** Screen time for a day from everywhere but this plan: the evening before,
   *  and deals kept. */
  elsewhere: (ymd: string) => number
  onSave: (draft: KidDayDraft, base: Record<string, KidMark>) => Promise<boolean>
  onMark: (blockId: string, minutes: KidMark | null) => Promise<boolean>
  /** One turn with Symphony: the raw day it drew, or null. */
  onTalk: (talk: KidDayTalkTurn[], draft: KidDayDraft) => Promise<unknown>
}

const asDraft = (d: KidDay): KidDayDraft => ({ blocks: d.blocks, tomorrow: d.tomorrow, earnsFor: d.earnsFor, marks: d.marks })
const shortDay = (ymd: string) => new Date(`${ymd}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })

export function KidDayPlanner({ name, today, now, day, onDay, saved, last, elsewhere, onSave, onMark, onTalk }: KidDayPlannerProps) {
  const [drafts, setDrafts] = useState<KidDayDraft[]>([])
  const [base, setBase] = useState<KidDayDraft | null>(null)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState<'save' | 'talk' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [talk, setTalk] = useState<KidDayTalkTurn[]>([])
  const [words, setWords] = useState('')

  const draft = drafts.at(-1) ?? null
  const shown = draft ?? (saved ? asDraft(saved) : null)
  const isToday = day === today
  const clock = hhmm(now)
  const at = shown && isToday ? dayAt(shown.blocks, now) : null
  const changed = useMemo(() => (draft && base ? changedBlocks(base, draft) : new Set<string>()), [draft, base])
  const tomorrow = addDays(day, 1)

  const push = (next: KidDayDraft) => {
    if (!draft) setBase(saved ? asDraft(saved) : null)
    setDrafts((d) => [...d, next])
    setProblem(null)
  }
  /** Typing in a field is one change, not one for each letter. */
  const revise = (next: KidDayDraft) => {
    if (!draft) return push(next)
    setDrafts((d) => (d.length > 1 || !editing ? [...d.slice(0, -1), next] : [...d, next]))
    setProblem(null)
  }
  const clear = () => { setDrafts([]); setBase(null); setEditing(false); setProblem(null) }

  const start = (blocks: KidDayBlock[], earnsFor: string) => { setTalk([]); push({ blocks, tomorrow: '', earnsFor, marks: {} }) }
  const startKind = (kind: KidDayKind) => start(starterBlocks(kind, isToday ? now : null), kind === 'evening' ? tomorrow : day)

  const save = async () => {
    if (!draft || busy) return
    const wrong = planProblem(draft.blocks)
    if (wrong) { setProblem(wrong); return }
    setBusy('save')
    const ok = await onSave({ ...draft, blocks: sortBlocks(draft.blocks.map((b) => ({ ...b, what: b.what.trim(), goal: b.goal.trim() }))), tomorrow: draft.tomorrow.trim() }, base?.marks ?? {})
    setBusy(null)
    if (ok) clear()
    else setProblem('That didn’t save. Check the connection and try again.')
  }

  const mark = async (b: KidDayBlock, m: KidMark) => {
    if (!shown || busy) return
    const next = shown.marks[b.id] === m ? null : m
    if (draft) {
      const marks = { ...draft.marks }
      if (next === null) {
        if (base && b.id in base.marks) return
        delete marks[b.id]
      } else marks[b.id] = next
      push({ ...draft, marks })
      return
    }
    setBusy('save')
    const ok = await onMark(b.id, next)
    setBusy(null)
    setProblem(ok ? null : 'That didn’t save. Check the connection and try again.')
  }

  const say = async (e: FormEvent) => {
    e.preventDefault()
    const said = words.trim()
    if (!said || busy || !shown) return
    const turns: KidDayTalkTurn[] = [...talk, { role: 'user', content: said }]
    setTalk(turns); setWords(''); setBusy('talk'); setProblem(null); setEditing(false)
    const raw = await onTalk(turns, shown).catch(() => null)
    const drawn = draftFromTalk(raw, shown, day)
    setBusy(null)
    if (!drawn) { setTalk(talk); setWords(said); setProblem('That didn’t go through. The day is unchanged; try saying it again.'); return }
    setTalk([...turns, { role: 'assistant', content: drawn.reply }])
    const d = drawn.draft
    if (changedBlocks(shown, d).size > 0 || d.blocks.length !== shown.blocks.length || d.tomorrow !== shown.tomorrow || d.earnsFor !== shown.earnsFor) push(d)
  }

  const setBlock = (id: string, patch: Partial<KidDayBlock>) => shown && revise({ ...shown, blocks: shown.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) })
  const removeBlock = (id: string) => shown && revise({ ...shown, blocks: shown.blocks.filter((b) => b.id !== id) })
  const addBlock = () => {
    if (!shown) return
    const lastStart = sortBlocks(shown.blocks).at(-1)?.start ?? '09:00'
    const h = Math.min(23, Number(lastStart.slice(0, 2)) + 1)
    revise({ ...shown, blocks: [...shown.blocks, { id: newBlockId(), start: `${String(h).padStart(2, '0')}:00`, what: '', goal: '', earns: true }] })
  }

  const own = shown ? earnedOn({ day, ...shown }) : 0
  const forToday = shown?.earnsFor !== tomorrow
  const carried = elsewhere(day)
  const total = Math.min(DAY_CAP, own + elsewhere(shown?.earnsFor ?? day))
  const lastSaid = talk.filter((t) => t.role === 'assistant').at(-1)

  return (
    <div className="kd">
      <div className="kd-days" role="group" aria-label="Which day">
        {[today, addDays(today, 1)].map((d, i) => (
          <button key={d} type="button" aria-pressed={d === day} disabled={!!draft || !!busy} onClick={() => { setTalk([]); setProblem(null); setEditing(false); onDay(d) }}>{i ? 'Tomorrow' : 'Today'}</button>
        ))}
      </div>

      {!shown && (
        <section className="kd-start" aria-label="Start a day">
          <h2>Start a day for {name}</h2>
          {carried > 0 && <p>{name} has {carried} minutes of screen time saved for {isToday ? 'today' : 'tomorrow'}.</p>}
          <button type="button" onClick={() => startKind('long')}><b>A long day</b><span>Hour by hour from 9 to 5. Earns screen time for the same day.</span></button>
          <button type="button" onClick={() => startKind('evening')}><b>An evening after an outing</b><span>Home, outside, dinner, something calm, bed. Earns for the next day.</span></button>
          {last && <button type="button" onClick={() => start(copyBlocks(last), last.earnsFor === last.day ? day : tomorrow)}><b>Same as {shortDay(last.day)}</b><span>{sortBlocks(last.blocks).slice(0, 3).map((b) => b.what).join(', ')}…</span></button>}
        </section>
      )}

      {shown && (
        <>
          <header className="kd-head">
            <p><b>{total} min</b> of screen time {forToday ? (isToday ? 'today' : 'tomorrow') : isToday ? 'for tomorrow' : 'for the day after'}<span> · up to 2 hours</span></p>
            <button type="button" onClick={() => { if (editing && draft) setDrafts((d) => [...d.slice(0, -1), { ...draft, blocks: sortBlocks(draft.blocks) }]); setEditing(!editing) }} disabled={!!busy}>
              {editing ? 'Done' : <><Pencil size={16} aria-hidden="true" />Change</>}
            </button>
          </header>

          <ol className="kd-rows">
            {(editing ? shown.blocks : sortBlocks(shown.blocks)).map((b) => {
              const marked = b.id in shown.marks
              const isNow = at?.current?.id === b.id
              const canMark = isToday && b.earns && b.start <= clock
              return (
                <li key={b.id} className={`${isNow ? 'is-now' : ''}${changed.has(b.id) ? ' is-changed' : ''}`}>
                  {editing && !marked ? (
                    <div className="kd-edit">
                      <input type="time" aria-label="Starts at" value={b.start} onChange={(e) => setBlock(b.id, { start: e.target.value })} />
                      <input type="text" aria-label="What happens" placeholder="What happens" maxLength={80} value={b.what} onChange={(e) => setBlock(b.id, { what: e.target.value })} />
                      <button type="button" aria-label={`Remove ${b.what || 'this part'}`} onClick={() => removeBlock(b.id)}><Trash2 size={18} aria-hidden="true" /></button>
                      <input type="text" className="is-wide" aria-label="What it looks like" placeholder="What it looks like, in their words" maxLength={140} value={b.goal} onChange={(e) => setBlock(b.id, { goal: e.target.value })} />
                      <label className="is-wide"><input type="checkbox" checked={b.earns} onChange={(e) => setBlock(b.id, { earns: e.target.checked })} />Can earn minutes</label>
                    </div>
                  ) : (
                    <>
                      <span className="kd-time">{blockClock(b.start)}{isNow && <em>Now</em>}</span>
                      <span className="kd-what"><b>{b.what}</b>{b.goal && <span>{b.goal}</span>}</span>
                      {canMark && (
                        <span className="kd-marks" role="group" aria-label={`Minutes for ${b.what}`}>
                          {MARKS.map((m) => (
                            <button key={m} type="button" aria-pressed={shown.marks[b.id] === m} aria-label={`${m} minutes. ${MARK_MEANING[m]}`} disabled={!!busy} onClick={() => void mark(b, m)}>{m}</button>
                          ))}
                        </span>
                      )}
                      {canMark && marked && <span className="kd-meaning">{MARK_MEANING[shown.marks[b.id]]}</span>}
                    </>
                  )}
                </li>
              )
            })}
          </ol>
          {editing && <button type="button" className="kd-add" onClick={addBlock} disabled={shown.blocks.length >= 24}><Plus size={18} aria-hidden="true" />Add a part</button>}

          <div className="kd-tomorrow">
            {editing ? (
              <><label>{isToday ? 'Tomorrow' : 'The day after'}<input type="text" maxLength={200} placeholder="Home all day" value={shown.tomorrow} onChange={(e) => revise({ ...shown, tomorrow: e.target.value })} /></label>
                {Object.keys(shown.marks).length === 0 && <label>Minutes are for<select value={shown.earnsFor} onChange={(e) => revise({ ...shown, earnsFor: e.target.value })}><option value={day}>the same day</option><option value={tomorrow}>the next day</option></select></label>}</>
            ) : <p><b>{isToday ? 'Tomorrow' : 'The day after'}</b> {shown.tomorrow || <span>Not said yet. {name} will want to know.</span>}</p>}
          </div>

          <footer className="kd-foot">
            <div aria-live="polite">{busy === 'talk' ? <p>Thinking…</p> : lastSaid && <p>{lastSaid.content}</p>}</div>
            {problem && <p className="kd-problem" role="alert">{problem}</p>}
            {draft && (
              <div className="kd-actions">
                <button type="button" className="is-main" disabled={!!busy} onClick={() => void save()}>{busy === 'save' ? 'Saving…' : saved ? 'Save changes' : 'Start this day'}</button>
                {drafts.length > 1 && <button type="button" disabled={!!busy} onClick={() => setDrafts((d) => d.slice(0, -1))}>Undo</button>}
                <button type="button" disabled={!!busy} onClick={() => { clear(); setTalk([]) }}>{saved ? 'Drop changes' : 'Never mind'}</button>
              </div>
            )}
            <form onSubmit={(e) => void say(e)}>
              <label htmlFor="kd-say" className="sr-only">Tell Symphony what to change</label>
              <textarea id="kd-say" rows={1} value={words} placeholder={isToday ? 'Home at 5:30, push it back' : 'Swap reading and lunch'} onChange={(e) => setWords(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void say(e) } }} />
              <DictationMicButton className="kd-mic" title="Speak" onTranscript={(t) => setWords((w) => (w ? `${w} ${t}` : t))} />
              <button type="submit" className="kd-send" aria-label="Send" disabled={!words.trim() || !!busy}><ArrowUp size={20} aria-hidden="true" /></button>
            </form>
          </footer>
        </>
      )}
      {!shown && problem && <p className="kd-problem" role="alert">{problem}</p>}
    </div>
  )
}
