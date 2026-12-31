// A kid's day on their own tablet (Scott, 2026-12-31): what is happening now,
// what is next, what comes tomorrow, and the minutes they've earned. Only on
// a day a grown-up has started one. Nothing to tap: a grown-up marks the hours.

import type { KidDay } from '@/lib/kids/kidDay'
import { DAY_CAP, blockClock, dayAt, earnedOn } from '@/lib/kids/kidDay'

/** One brick is ten minutes. */
function Bricks({ minutes }: { minutes: number }) {
  return <span className="kk-bricks" aria-hidden="true">{Array.from({ length: Math.round(minutes / 10) }, (_, i) => <i key={i} />)}</span>
}

export function KidDayBoard({ day, today, now }: { day: KidDay | null; today: number; now: Date }) {
  const at = day ? dayAt(day.blocks, now) : null
  const forTomorrow = !!day && day.earnsFor !== day.day
  const saved = forTomorrow ? Math.min(DAY_CAP, earnedOn(day)) : 0
  const lead = at?.current ?? at?.next[0] ?? null
  const rest = at ? (at.current ? at.next : at.next.slice(1)) : []
  return (
    <section className="kk-day" aria-label="My day">
      {lead && (
        <div className="kk-day-now">
          <p>{at!.current ? (at!.until ? `Now, until ${blockClock(at!.until)}` : 'Now') : `First, at ${blockClock(lead.start)}`}</p>
          <h2>{lead.what}</h2>
          {lead.goal && <p className="kk-day-goal">{lead.goal}</p>}
        </div>
      )}
      {(rest.length > 0 || day?.tomorrow) && (
        <ol className="kk-day-next">
          {rest.map((b, i) => (
            <li key={b.id} className={i === 0 ? 'is-first' : ''}>
              <span>{i === 0 && at!.current ? `Next, ${blockClock(b.start)}` : blockClock(b.start)}</span>
              <b>{b.what}</b>
            </li>
          ))}
          {day?.tomorrow && <li className="is-tomorrow"><span>Tomorrow</span><b>{day.tomorrow}</b></li>}
        </ol>
      )}
      <div className="kk-day-earned">
        {forTomorrow && <p><span>Screen time for tomorrow</span><Bricks minutes={saved} /><b>{saved} min</b></p>}
        {(!forTomorrow || today > 0) && <p><span>Screen time today</span><Bricks minutes={today} /><b>{today} min</b></p>}
      </div>
    </section>
  )
}
