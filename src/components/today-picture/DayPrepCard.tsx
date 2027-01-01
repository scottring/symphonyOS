import { useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, ListPlus, MessageCircle } from 'lucide-react'
import type { DayPrep } from '@/lib/today/dayPrep'
import { handledLines, lineAsTitle, namedOn, prepLines, saveHandled } from '@/lib/today/prepLines'
import { formatTimeLong } from '@/lib/timeUtils'
import '@/styles/day-prep.css'

export interface PrepActions {
  /** Whose handled lines these are, and for which day. */
  userId: string
  ymd: string
  /** The day's own things, so a line that names one can open it. */
  items: readonly { id: string; title: string }[]
  onOpen: (id: string) => void
  /** Take the line to the conversation beside the day. */
  onTalk?: (line: string) => void
  /** Put it on this day's to-dos; false when it did not save. */
  onAdd?: (title: string) => Promise<boolean>
}

/** What was got ready for the day, by Hermes or Symphony. One line until it is opened on Today;
 *  open beside the day being talked through. Each line can be checked off, or tapped for what to do with it. */
export function DayPrepCard({ prep, open: startOpen = false, again, working = false, actions }: { prep: DayPrep; open?: boolean; again?: () => void; working?: boolean; actions?: PrepActions }) {
  const [open, setOpen] = useState(startOpen)
  const [at, setAt] = useState<string | null>(null)
  const [handled, setHandled] = useState(() => (actions ? handledLines(actions.userId, actions.ymd) : []))
  const [adding, setAdding] = useState<{ line: string; state: 'busy' | 'done' | 'failed' } | null>(null)
  const lines = prepLines(prep)
  const left = lines.filter((l) => !handled.includes(l))
  const quiet = prep.sections.find((s) => s.name === 'Couldn’t check')
  const first = left[0] ?? (lines.length ? 'All taken care of.' : quiet?.lines[0])

  const toggle = (line: string) => {
    if (!actions) return
    const now = handled.includes(line) ? handled.filter((l) => l !== line) : [...handled, line]
    setHandled(now)
    saveHandled(actions.userId, actions.ymd, now)
    if (at === line) setAt(null)
  }
  const add = async (line: string) => {
    setAdding({ line, state: 'busy' })
    const ok = await actions!.onAdd!(lineAsTitle(line)).catch(() => false)
    setAdding({ line, state: ok ? 'done' : 'failed' })
  }

  const row = (line: string) => {
    if (!actions) return <li key={line} className="dp-plain">{line}</li>
    const done = handled.includes(line)
    const named = namedOn(line, actions.items)
    const mine = adding?.line === line ? adding.state : null
    const added = mine === 'done' || actions.items.some((i) => i.title === lineAsTitle(line))
    return <li key={line} className={`dp-line${done ? ' is-done' : ''}`}>
      <button type="button" role="checkbox" aria-checked={done} aria-label={`Taken care of: ${line}`} className="dp-check" onClick={() => toggle(line)}><span>{done && <Check size={15} strokeWidth={3} aria-hidden="true" />}</span></button>
      <div>
        <button type="button" className="dp-words" aria-expanded={at === line} onClick={() => setAt(at === line ? null : line)}>{line}</button>
        {at === line && <div className="dp-do">
          {named && <button type="button" onClick={() => actions.onOpen(named.id)}><ArrowUpRight size={18} aria-hidden="true" />Open it</button>}
          {actions.onTalk && <button type="button" onClick={() => { setAt(null); actions.onTalk!(line) }}><MessageCircle size={18} aria-hidden="true" />Talk it through</button>}
          {actions.onAdd && !named && (added
            ? <span role="status"><Check size={18} aria-hidden="true" />On your to-dos</span>
            : <button type="button" disabled={mine === 'busy'} onClick={() => { void add(line) }}><ListPlus size={18} aria-hidden="true" />{mine === 'busy' ? 'Adding…' : 'Add to to-dos'}</button>)}
          {mine === 'failed' && <p role="alert">That didn’t save. Try again.</p>}
        </div>}
      </div>
    </li>
  }

  return <section className={`dp${open ? ' is-open' : ''}`} aria-label="Prepared for you">
    <button type="button" className="dp-head" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span><b>Prepared for you</b>{!open && <span>{first}</span>}</span>
      {!open && left.length > 1 && <small>{left.length - 1} more</small>}
      <ChevronDown size={20} aria-hidden="true" />
    </button>
    {open && <div className="dp-rest">
      {prep.day && <ul>{row(prep.day)}</ul>}
      {prep.sections.map((s) => <section key={s.name} className={s === quiet ? 'is-quiet' : undefined}>
        <h3>{s.name}</h3>
        <ul>{s.lines.map((l) => (s === quiet ? <li key={l} className="dp-plain">{l}</li> : row(l)))}</ul>
      </section>)}
      {prep.prepared && <p>By {prep.by ?? 'Hermes'}, {prep.prepared.toLocaleDateString('en-US', { weekday: 'long' })} at {formatTimeLong(prep.prepared)}</p>}
      {again && <button type="button" className="dp-again" disabled={working} onClick={again}>{working ? 'Preparing…' : 'Prepare it again'}</button>}
    </div>}
  </section>
}
