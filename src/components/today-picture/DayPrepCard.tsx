import { ChevronDown } from 'lucide-react'
import type { DayPrep } from '@/lib/today/dayPrep'
import { formatTimeLong } from '@/lib/timeUtils'
import '@/styles/day-prep.css'

/** What was got ready for the day, by Hermes or Symphony. One line until it is opened on Today;
 *  open beside the day being talked through. */
export function DayPrepCard({ prep, open = false, again, working = false }: { prep: DayPrep; open?: boolean; again?: () => void; working?: boolean }) {
  const first = prep.day || prep.sections[0].lines[0]
  const more = prep.sections.length > 0 || !!again
  const words = <><b>Prepared for you</b><span>{first}</span></>
  const rest = <div className="dp-rest">
    {prep.sections.map((s) => <section key={s.name} className={s.name === 'Couldn’t check' ? 'is-quiet' : undefined}>
      <h3>{s.name}</h3>
      <ul>{s.lines.map((l) => <li key={l}>{l}</li>)}</ul>
    </section>)}
    {prep.prepared && <p>By {prep.by ?? 'Hermes'}, {prep.prepared.toLocaleDateString('en-US', { weekday: 'long' })} at {formatTimeLong(prep.prepared)}</p>}
    {again && <button type="button" className="dp-again" disabled={working} onClick={again}>{working ? 'Preparing…' : 'Prepare it again'}</button>}
  </div>
  return more
    ? <details className="dp" open={open}><summary><div>{words}</div><ChevronDown size={20} aria-hidden="true" /></summary>{rest}</details>
    : <div className="dp"><div className="dp-only">{words}</div></div>
}
