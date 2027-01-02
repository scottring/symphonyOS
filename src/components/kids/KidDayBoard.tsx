// A kid's day on their own tablet (Scott, 2026-12-31): what is happening now,
// what is next, what comes tomorrow, and the minutes they've earned. Only on
// a day a grown-up has started one, or made a deal (2027-01-01). A grown-up
// marks the hours and says how a deal went; the kid's one tap is "I agree".

import { useState } from 'react'
import { Check } from 'lucide-react'
import type { KidDay } from '@/lib/kids/kidDay'
import { blockClock, dayAt, worthOf } from '@/lib/kids/kidDay'
import { dealMinutes, type KidDeal } from '@/lib/kids/kidDeals'

/** One brick is ten minutes. */
function Bricks({ minutes }: { minutes: number }) {
  return <span className="kk-bricks" aria-hidden="true">{Array.from({ length: Math.round(minutes / 10) }, (_, i) => <i key={i} />)}</span>
}

/** One deal: its words until agreed, then a reminder, then what it earned. */
function Deal({ deal, ymd, onAgree }: { deal: KidDeal; ymd: string; onAgree?: (d: KidDeal) => Promise<boolean> }) {
  const [state, setState] = useState<'asking' | 'again' | null>(null)
  const when = deal.day === ymd ? 'Our deal' : deal.day > ymd ? 'Our deal for tomorrow' : 'Our deal from yesterday'
  if (deal.outcome) return (
    <article className="kk-deal is-kept">
      <p>{when}</p><h3>{deal.title}</h3>
      <p className="kk-deal-won">{deal.outcome === 'did' ? 'You did it!' : 'You did it with help.'} <b>{dealMinutes(deal, deal.outcome)} min</b></p>
    </article>
  )
  return (
    <article className={`kk-deal${deal.agreed ? ' is-agreed' : ''}`}>
      <p>{when}<b>{deal.worth} min</b></p>
      <h3>{deal.title}</h3>
      <ul>{deal.promises.map((p, i) => <li key={i}>{p}</li>)}</ul>
      {deal.alwaysOk && <p className="kk-deal-ok"><b>Always OK</b> {deal.alwaysOk}</p>}
      {deal.agreed ? <p className="kk-deal-yes"><Check aria-hidden="true" />I agreed</p> : onAgree && (
        <button type="button" disabled={state === 'asking'} onClick={() => {
          setState('asking')
          void onAgree(deal).catch(() => false).then((ok) => setState(ok ? null : 'again'))
        }}>{state === 'again' ? 'Read it again, then tap: I agree' : 'I agree'}</button>
      )}
    </article>
  )
}

export function KidDayBoard({ day, ymd, today, tomorrow, now, deals = [], onAgree }: {
  day: KidDay | null
  ymd: string
  /** Screen time for today and saved for tomorrow. */
  today: number
  tomorrow: number
  now: Date
  deals?: KidDeal[]
  onAgree?: (d: KidDeal) => Promise<boolean>
}) {
  const at = day ? dayAt(day.blocks, now) : null
  const forTomorrow = tomorrow > 0 || (!!day && day.earnsFor !== day.day)
  const lead = at?.current ?? at?.next[0] ?? null
  const rest = at ? (at.current ? at.next : at.next.slice(1)) : []
  return (
    <section className={`kk-day${lead && deals.length > 0 ? ' has-both' : ''}`} aria-label="My day">
      {deals.length > 0 && <div className="kk-deals">{deals.map((d) => <Deal key={d.id} deal={d} ymd={ymd} onAgree={onAgree} />)}</div>}
      {lead && (
        <div className="kk-day-now">
          <p>{at!.current ? (at!.until ? `Now, until ${blockClock(at!.until)}` : 'Now') : `First, at ${blockClock(lead.start)}`}</p>
          <h2>{lead.what}</h2>
          {lead.goal && <p className="kk-day-goal">{lead.goal}</p>}
          {lead.earns && <p className="kk-day-worth">{day && lead.id in day.marks ? `I earned ${day.marks[lead.id]} minutes` : `I can earn up to ${worthOf(lead)} minutes`}{lead.prize && <b>{lead.prize}</b>}</p>}
        </div>
      )}
      {(rest.length > 0 || day?.tomorrow) && (
        <ol className="kk-day-next">
          {rest.map((b, i) => (
            <li key={b.id} className={i === 0 ? 'is-first' : ''}>
              <span>{i === 0 && at!.current ? `Next, ${blockClock(b.start)}` : blockClock(b.start)}</span>
              <b>{b.what}</b>
              {b.earns && <small>up to {worthOf(b)} min</small>}
            </li>
          ))}
          {day?.tomorrow && <li className="is-tomorrow"><span>Tomorrow</span><b>{day.tomorrow}</b></li>}
        </ol>
      )}
      <div className="kk-day-earned">
        {forTomorrow && <p><span>Screen time for tomorrow</span><Bricks minutes={tomorrow} /><b>{tomorrow} min</b></p>}
        {(!forTomorrow || today > 0) && <p><span>Screen time today</span><Bricks minutes={today} /><b>{today} min</b></p>}
      </div>
    </section>
  )
}
