// A kid's day, from a grown-up's phone (Scott, 2026-12-31): start one from a
// saved shape, mark each hour 0, 10 or 20, or change it by hand. Changes wait
// for Save; marking an hour saves straight away. Changing it by talking is
// KidTalk's, around this. Presentational: KidDayPage reads and writes.

import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react'
import {
  DAY_CAP, HOW_MEANING, WORTHS, addDays, blockClock, changedBlocks, copyBlocks, dayAt, earnedOn, hhmm, howOf, marksFor, newBlockId, planProblem, sortBlocks, worthOf,
  starterBlocks, type KidDay, type KidDayBlock, type KidDayDraft, type KidDayKind, type KidMark,
} from '@/lib/kids/kidDay'
import { partRoom } from '@/lib/kids/kidPicture'
import { KidPicture } from './KidPicture'
import '@/styles/kid-day.css'

export interface KidDayTalkTurn { role: 'user' | 'assistant'; content: string }

export interface KidDayPlannerProps {
  name: string
  /** The kid's bedroom in the painted house. */
  room: string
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
  /** Something here waits for Save, so talking has to wait too. */
  onPlanning: (on: boolean) => void
  /** Symphony is answering: changing it by hand waits. */
  locked?: boolean
}

const asDraft = (d: KidDay): KidDayDraft => ({ blocks: d.blocks, tomorrow: d.tomorrow, earnsFor: d.earnsFor, marks: d.marks })
const shortDay = (ymd: string) => new Date(`${ymd}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })

export function KidDayPlanner({ name, room, today, now, day, onDay, saved, last, elsewhere, onSave, onMark, onPlanning, locked = false }: KidDayPlannerProps) {
  const [drafts, setDrafts] = useState<KidDayDraft[]>([])
  const [base, setBase] = useState<KidDayDraft | null>(null)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState<'save' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const draft = drafts.at(-1) ?? null
  const shown = draft ?? (saved ? asDraft(saved) : null)
  const isToday = day === today
  const clock = hhmm(now)
  const at = shown && isToday ? dayAt(shown.blocks, now) : null
  const changed = useMemo(() => (draft && base ? changedBlocks(base, draft) : new Set<string>()), [draft, base])
  const tomorrow = addDays(day, 1)
  const planning = editing || !!draft
  useEffect(() => { onPlanning(planning) }, [planning, onPlanning])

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

  const start = (blocks: KidDayBlock[], earnsFor: string) => push({ blocks, tomorrow: '', earnsFor, marks: {} })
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
  // What's over is one tap away, so the day opens on now.
  const early = shown && at?.current && !editing ? sortBlocks(shown.blocks).filter((b) => b.start < at.current!.start) : []
  const toMark = early.filter((b) => b.earns && !(b.id in shown!.marks)).length
  const rest = shown ? (editing ? shown.blocks : sortBlocks(shown.blocks).filter((b) => !early.includes(b))) : []

  const part = (b: KidDayBlock) => {
    const marked = shown!.marks[b.id]
    const isNow = at?.current?.id === b.id
    const canMark = isToday && b.earns && b.start <= clock
    if (editing && marked === undefined) return (
      <li key={b.id} className="is-editing">
        <div className="kd-edit">
          <input type="time" aria-label="Starts at" value={b.start} onChange={(e) => setBlock(b.id, { start: e.target.value })} />
          <input type="text" aria-label="What happens" placeholder="What happens" maxLength={80} value={b.what} onChange={(e) => setBlock(b.id, { what: e.target.value })} />
          <button type="button" aria-label={`Remove ${b.what || 'this part'}`} onClick={() => removeBlock(b.id)}><Trash2 size={18} aria-hidden="true" /></button>
          <input type="text" className="is-wide" aria-label="What it looks like" placeholder="What it looks like, in their words" maxLength={140} value={b.goal} onChange={(e) => setBlock(b.id, { goal: e.target.value })} />
          <label className="is-wide"><input type="checkbox" checked={b.earns} onChange={(e) => setBlock(b.id, { earns: e.target.checked })} />Can earn minutes</label>
          {b.earns && <input type="text" className="is-wide" aria-label="A prize too" placeholder="A prize too, if you like" maxLength={80} value={b.prize ?? ''} onChange={(e) => setBlock(b.id, { prize: e.target.value })} />}
          {b.earns && <label className="is-wide">Worth <select value={worthOf(b)} onChange={(e) => setBlock(b.id, { worth: WORTHS.find((w) => w === Number(e.target.value) && w !== 20) })}>{WORTHS.map((w) => <option key={w} value={w}>{w} minutes</option>)}</select></label>}
        </div>
      </li>
    )
    return (
      <li key={b.id} className={`${isNow ? 'is-now' : ''}${changed.has(b.id) ? ' is-changed' : ''}`}>
        <KidPicture room={partRoom(b.what, room)} />
        <div className="kd-words">
          <span className="kd-time">{isNow && <em>Now </em>}{blockClock(b.start)}</span>
          <span className="kd-what"><b>{b.what}</b>{b.goal && <span>{b.goal}</span>}{b.earns && !canMark && <em>{b.worth ? `Can earn up to ${b.worth} minutes` : 'Can earn minutes'}</em>}{b.earns && b.prize && <em>Plus: {b.prize}</em>}</span>
          {canMark && (
            <span className="kd-marks" role="group" aria-label={`Minutes for ${b.what}`}>
              {marksFor(b).map((m) => (
                <button key={m} type="button" aria-pressed={marked === m} aria-label={`${m} minutes. ${HOW_MEANING[howOf(b, m)]}`} disabled={!!busy} onClick={() => void mark(b, m)}>{m}</button>
              ))}
            </span>
          )}
          {canMark && marked !== undefined && <span className="kd-meaning">{HOW_MEANING[howOf(b, marked)]}</span>}
        </div>
      </li>
    )
  }

  return (
    <div className="kd">
      <div className="kd-days" role="group" aria-label="Which day">
        {[today, addDays(today, 1)].map((d, i) => (
          <button key={d} type="button" aria-pressed={d === day} disabled={!!draft || !!busy} onClick={() => { setProblem(null); setEditing(false); onDay(d) }}>{i ? 'Tomorrow' : 'Today'}</button>
        ))}
      </div>

      {!shown && (
        <section className="kd-start" aria-label="Start a day">
          <h2>Start a day for {name}</h2>
          {carried > 0 && <p>{name} has {carried} minutes of screen time saved for {isToday ? 'today' : 'tomorrow'}.</p>}
          <button type="button" disabled={locked} onClick={() => startKind('long')}><b>A long day</b><span>Hour by hour from 9 to 5. Earns screen time for the same day.</span></button>
          <button type="button" disabled={locked} onClick={() => startKind('evening')}><b>An evening after an outing</b><span>Home, outside, dinner, something calm, bed. Earns for the next day.</span></button>
          {last && <button type="button" disabled={locked} onClick={() => start(copyBlocks(last), last.earnsFor === last.day ? day : tomorrow)}><b>Same as {shortDay(last.day)}</b><span>{sortBlocks(last.blocks).slice(0, 3).map((b) => b.what).join(', ')}…</span></button>}
        </section>
      )}

      {shown && (
        <>
          <header className="kd-head">
            <p><b>{total} min</b> of screen time {forToday ? (isToday ? 'today' : 'tomorrow') : isToday ? 'for tomorrow' : 'for the day after'}<span> · up to 2 hours</span></p>
            <button type="button" onClick={() => { if (editing && draft) setDrafts((d) => [...d.slice(0, -1), { ...draft, blocks: sortBlocks(draft.blocks) }]); setEditing(!editing) }} disabled={!!busy || (locked && !editing)}>
              {editing ? 'Done' : <><Pencil size={16} aria-hidden="true" />Change</>}
            </button>
          </header>

          {early.length > 0 && (
            <details className="kd-early">
              <summary><ChevronRight size={18} aria-hidden="true" />Earlier today<span>{toMark > 0 ? `${toMark} to mark` : 'All marked'}</span></summary>
              <ol className="kd-rows">{early.map(part)}</ol>
            </details>
          )}
          <ol className="kd-rows">{rest.map(part)}</ol>
          {editing && <button type="button" className="kd-add" onClick={addBlock} disabled={shown.blocks.length >= 24}><Plus size={18} aria-hidden="true" />Add a part</button>}

          <div className="kd-tomorrow">
            {editing ? (
              <><label>{isToday ? 'Tomorrow' : 'The day after'}<input type="text" maxLength={200} placeholder="Home all day" value={shown.tomorrow} onChange={(e) => revise({ ...shown, tomorrow: e.target.value })} /></label>
                {Object.keys(shown.marks).length === 0 && <label>Minutes are for<select value={shown.earnsFor} onChange={(e) => revise({ ...shown, earnsFor: e.target.value })}><option value={day}>the same day</option><option value={tomorrow}>the next day</option></select></label>}</>
            ) : <p><b>{isToday ? 'Tomorrow' : 'The day after'}</b> {shown.tomorrow || <span>Not said yet. {name} will want to know.</span>}</p>}
          </div>

          {(draft || problem) && <footer className="kd-foot">
            {problem && <p className="kd-problem" role="alert">{problem}</p>}
            {draft && (
              <div className="kd-actions">
                <button type="button" className="is-main" disabled={!!busy} onClick={() => void save()}>{busy === 'save' ? 'Saving…' : saved ? 'Save changes' : 'Start this day'}</button>
                {drafts.length > 1 && <button type="button" disabled={!!busy} onClick={() => setDrafts((d) => d.slice(0, -1))}>Undo</button>}
                <button type="button" disabled={!!busy} onClick={clear}>{saved ? 'Drop changes' : 'Never mind'}</button>
              </div>
            )}
          </footer>}
        </>
      )}
      {!shown && problem && <p className="kd-problem" role="alert">{problem}</p>}
    </div>
  )
}
