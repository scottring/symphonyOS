// How the kid's day is going (MagicDay.tsx): one question at a time, and
// the screen time it comes to. A tap is saved at once. Nothing takes minutes
// away: a hard hour is none, and the next one starts fresh.

import { useState, type ReactNode } from 'react'
import { TvMinimalPlay } from 'lucide-react'
import { blockClock, DAY_CAP, MARKS, type KidMark } from '@/lib/kids/kidDay'
import { formatTimeLong } from '@/lib/timeUtils'
import { dealMinutes, OUTCOMES, OUTCOME_NAMES, type DealOutcome } from '@/lib/kids/kidDeals'
import { dealsToClose, kidMinutes, partToMark, type KidLane } from '@/lib/today/magicTimeline'
import { Bricks } from './Bricks'
import '@/styles/kid-tray.css'

const NAMES: Record<KidMark, string> = { 0: 'Hard hour', 10: 'With help', 20: 'On their own' }

export function KidTray({ lane, now, today, picked, onPick, onSay, busy, quiet = false, selector, watch }: {
  lane: KidLane
  now: Date
  today: string
  /** The part tapped on the timeline. */
  picked: string | null
  onPick: (blockId: string | null) => void
  onSay?: (words: string) => void
  busy: boolean
  /** Only the minutes: something else has the floor. */
  quiet?: boolean
  selector?: ReactNode
  watch?: { start: Date; until: string }
}) {
  const { kid, plan } = lane
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const { minutes, tomorrow } = kidMinutes(lane)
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
  const watchEnd = watch && new Date(watch.start)
  if (watch && watchEnd) {
    const [hour, minute] = watch.until.split(':').map(Number)
    watchEnd.setHours(hour, minute)
  }
  const words = `${minutes} ${minutes >= DAY_CAP ? 'minutes, the most in a day' : 'minutes earned'}${tomorrow ? ' for tomorrow' : ''}`
  return <section className="mt-tray" aria-label={`How ${kid.name}’s day is going`}>
    <div className="mt-sum">
      {selector}
      <div>
        <p role="status" aria-label={`${kid.name}’s screen time`}><b>{kid.name}</b> · {words}</p>
        <Bricks of={DAY_CAP / 10} filled={minutes / 10} className="is-tray" />
        {watch && watchEnd && <span key={watch.until} className="mt-until"><TvMinimalPlay size={17} aria-hidden="true" />{formatTimeLong(watch.start)} – {formatTimeLong(watchEnd)}</span>}
      </div>
      {!quiet && onSay && plan.day === today && <button type="button" disabled={busy} onClick={() => onSay(`${kid.name} is having a hard moment right now. What do I do and say?`)}>Hard moment?</button>}
    </div>
    {!quiet && part && <div className="mt-ask" role="group" aria-label={`How did ${part.what} go?`}>
      <h3>{blockClock(part.start)} · How did “{part.what}” go?</h3>
      <div>{MARKS.map((m) => <button key={m} type="button" aria-pressed={mark === m} disabled={saving} onClick={() => void run(kid.mark?.(part.id, mark === m ? null : m))}>{NAMES[m]}<small>{m ? `+${m}` : 'Fresh start'}</small></button>)}</div>
    </div>}
    {!quiet && deal && <div className="mt-ask" role="group" aria-label={`How did ${deal.title} go?`}>
      <h3>The deal: {deal.title}</h3>
      <div>{OUTCOMES.map((o: DealOutcome) => <button key={o} type="button" disabled={saving} onClick={() => void run(kid.close?.(deal.id, o))}>{OUTCOME_NAMES[o]}<small>{o === 'not' ? 'Fresh start' : `+${dealMinutes(deal, o)}`}</small></button>)}</div>
    </div>}
    {failed && <p className="ld-error" role="alert">That didn’t save. Check the connection and tap it again.</p>}
  </section>
}
