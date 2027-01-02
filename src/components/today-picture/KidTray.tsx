// How the kid's day is going (MagicDay.tsx): one question at a time, and
// the screen time it comes to. A tap is saved at once. Nothing takes minutes
// away: a hard hour is none, and the next one starts fresh.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Pencil, Star, TvMinimalPlay } from 'lucide-react'
import { blockClock, DAY_CAP, howOf, marksFor, type KidHow } from '@/lib/kids/kidDay'
import { dealMinutes, OUTCOMES, OUTCOME_NAMES, type DealOutcome } from '@/lib/kids/kidDeals'
import { kidPath, type PathStop } from '@/lib/today/kidPath'
import { dealsToClose, partToMark, type KidLane } from '@/lib/today/magicTimeline'
import { Bricks } from './Bricks'
import '@/styles/kid-tray.css'

const NAMES: Record<KidHow, string> = { hard: 'Hard hour', help: 'With help', own: 'On their own' }

export function KidTray({ lane, now, today, picked, onPick, onSay, busy, onEdit }: {
  lane: KidLane
  now: Date
  today: string
  /** The part tapped on the timeline. */
  picked: string | null
  onPick: (blockId: string | null) => void
  onSay?: (words: string) => void
  busy: boolean
  /** Change the goals and prizes by hand. */
  onEdit?: () => void
}) {
  const { kid, plan } = lane
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const path = kidPath(lane, now, today), { minutes, tomorrow, could } = path
  // An hour that is only in the draft has nothing saved to mark yet.
  const saved = new Set(kid.plan?.blocks.map((b) => b.id))
  const part = kid.mark ? partToMark({ ...plan, blocks: plan.blocks.filter((b) => saved.has(b.id)) }, now, today, picked) : null
  const deal = !part && kid.close ? dealsToClose(kid, plan.day, today)[0] : undefined
  const mark = part ? plan.marks[part.id] : undefined
  const run = async (job: Promise<boolean> | undefined) => {
    if (!job || saving) return
    setSaving(true)
    const ok = await job.catch(() => false)
    setSaving(false); setFailed(!ok)
    if (ok) onPick(null)
  }
  const words = `${minutes} ${minutes >= DAY_CAP ? 'minutes, the most in a day' : 'minutes earned'}${tomorrow ? ' for tomorrow' : ''}`
  return <section className="mt-tray" aria-label={`How ${kid.name}’s day is going`}>
    <div className="mt-sum">
      <div>
        <p role="status" aria-label={`${kid.name}’s screen time`}><b>{kid.name}</b> · {words}</p>
        <Bricks of={DAY_CAP / 10} filled={minutes / 10} className="is-tray" />
      </div>
      {(onEdit || (onSay && plan.day === today)) && <span className="mt-help">
        {onEdit && <button type="button" className="is-edit" onClick={onEdit}><Pencil aria-hidden="true" /><span>Change goals<span className="mt-more"> and prizes</span></span></button>}
        {onSay && plan.day === today && <>
        <button type="button" disabled={busy} onClick={() => onSay(`Give me a few ideas to help ${kid.name} with the next part of the day: what to encourage, what it could earn, and how to score it.`)}>Ideas?</button>
        <button type="button" disabled={busy} onClick={() => onSay(`${kid.name} is having a hard moment right now. What do I do and say?`)}>Hard moment?</button></>}
      </span>}
    </div>
    {path.stops.length > 0 && <Path stops={path.stops} name={kid.name} picked={part?.id ?? null} onPick={onPick} />}
    {(path.says || could > minutes) && <p className="mt-says">{path.says} {could > minutes && <>{kid.name} can still reach <b>{could} minutes</b>.</>}</p>}
    {part && <div className="mt-ask" role="group" aria-label={`How did ${part.what} go?`}>
      <h3>{blockClock(part.start)} · How did “{part.what}” go?</h3>
      <div>{marksFor(part).map((m) => <button key={m} type="button" aria-pressed={mark === m} disabled={saving} onClick={() => void run(kid.mark?.(part.id, mark === m ? null : m))}>{NAMES[howOf(part, m)]}<small>{m ? `+${m}` : 'Fresh start'}</small></button>)}</div>
    </div>}
    {deal && <div className="mt-ask" role="group" aria-label={`How did ${deal.title} go?`}>
      <h3>The deal: {deal.title}</h3>
      <div>{OUTCOMES.map((o: DealOutcome) => <button key={o} type="button" disabled={saving} onClick={() => void run(kid.close?.(deal.id, o))}>{OUTCOME_NAMES[o]}<small>{o === 'not' ? 'Fresh start' : `+${dealMinutes(deal, o)}`}</small></button>)}</div>
    </div>}
    {failed && <p className="ld-error" role="alert">That didn’t save. Check the connection and tap it again.</p>}
  </section>
}

const WORTH: Record<PathStop['state'], (s: PathStop) => string> = {
  earned: (s) => `+${s.got} min`, fresh: () => '0 min', wait: (s) => `Up to ${s.worth}`, next: (s) => `Up to ${s.worth}`, later: (s) => `Up to ${s.worth}`, use: (s) => `Use ${s.total} min`,
}

/** The stops in order: what was earned when and why, what is next, and when
 *  the minutes are used. It opens on the one that matters now. */
function Path({ stops, name, picked, onPick }: { stops: readonly PathStop[]; name: string; picked: string | null; onPick: (id: string | null) => void }) {
  const list = useRef<HTMLOListElement>(null)
  const here = (stops.find((s) => s.state === 'wait') ?? stops.find((s) => s.state === 'next') ?? stops.at(-1))?.id
  useEffect(() => {
    const el = list.current, stop = el?.querySelector<HTMLElement>('[data-here]')
    if (el && stop) el.scrollLeft = stop.offsetLeft - el.clientWidth / 2 + stop.offsetWidth / 2
  }, [here])
  return <ol ref={list} className="mt-path" aria-label={`${name}’s path to screen time`}>{stops.map((s) => <li key={s.id} className={`is-${s.state}${picked === s.id ? ' is-picked' : ''}`} {...(s.id === here ? { 'data-here': '' } : {})}>
    <Stop onPick={s.at && (s.got !== undefined || s.state === 'wait') ? () => onPick(s.id) : undefined}>
      <span className="mt-stop" aria-hidden="true">{s.state === 'use' ? <TvMinimalPlay /> : s.state === 'earned' ? <Check /> : s.state === 'next' ? <Star /> : null}</span>
      <small>{s.at ? blockClock(s.at) : s.id === 'before' ? 'Saved' : 'The deal'}{s.state === 'next' && ' · Next'}</small>
      <b>{s.what}</b>
      <strong>{WORTH[s.state](s)}</strong>
      {s.prize && <em className="mt-prize">{s.got ? 'And' : 'Plus'}: {s.prize}</em>}
      {s.why && <span className="mt-why">{s.why}</span>}
    </Stop>
  </li>)}</ol>
}
/** Only an hour that has begun can be opened to say how it went. */
const Stop = ({ onPick, children }: { onPick?: () => void; children: ReactNode }) => (onPick ? <button type="button" onClick={onPick}>{children}</button> : <div>{children}</div>)
