import type { WallTodayRow } from '@/lib/wall/wallMomentsModel'
import type { FamilyMember } from '@/types/family'
import { createElement } from 'react'
import { Clock } from 'lucide-react'
import { itemIcon } from '@/lib/today/itemIcon'
import { arcPath, dayFraction, placeStops, pointAt } from '@/components/today-picture/sunPath'

/**
 * The household's day as the sun's path across the wall's sky (illustrated
 * wall, Scott approved 2026-12-04, mockup BgVT67cSgVj5yNyr8A9RPc board
 * "Kitchen wall"). The same drawing the picture Today uses: each timed thing
 * a stop with its icon, time and name; what has passed fades; a now dot.
 * From across the kitchen: where the day's things fall and how far along it
 * is. Each stop opens its row, as the list did.
 */
export function WallDayPath({ rows, now, showNow, members, onTapRow }: {
  rows: WallTodayRow[]
  now: Date
  showNow: boolean
  members: FamilyMember[]
  onTapRow: (id: string) => void
}) {
  const timed = rows.filter((r) => r.startsAt != null)
  const stops = placeStops(timed.map((r) => ({ item: r, at: new Date(r.startsAt!) })))
  const nowPoint = showNow ? pointAt(dayFraction(now)) : null
  const firstName = (id: string) => members.find((m) => m.id === id)?.name.split(' ')[0]
  return (
    <section className="kp-path" aria-label="The day">
      <svg viewBox="0 0 1000 300" preserveAspectRatio="none" className="kp-path-svg" aria-hidden="true">
        <path d={arcPath(1000, 300)} className="kp-path-line" vectorEffect="non-scaling-stroke" />
      </svg>
      {nowPoint && <span className="kp-now" style={{ left: `${nowPoint.x * 100}%`, top: `${nowPoint.y * 100}%` }}><span>now</span></span>}
      {stops.map(({ item: r, x, y, labelAbove }) => {
        const who = r.owners.map(firstName).filter(Boolean).join(' & ')
        const time = new Date(r.startsAt!).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/, '')
        return (
          <button key={r.id} type="button" className={`kp-stop is-${r.kind}${r.past && !r.open ? ' is-past' : ''}${r.now ? ' is-now' : ''}`}
            style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
            onClick={() => onTapRow(r.id)}
            aria-label={`${r.title}, ${r.time}${who ? `, ${who}` : ''}`}>
            <span className="kp-disc">{createElement(itemIcon(r.title) ?? Clock, { size: 30, strokeWidth: 1.7, 'aria-hidden': true })}</span>
            <span className={`kp-label${labelAbove ? ' is-above' : ''}`}>
              <b>{time}</b>
              <span>{r.title}</span>
              {who && <small>{who}</small>}
            </span>
          </button>
        )
      })}
      {timed.length === 0 && <p className="kp-free">Nothing on the clock today.</p>}
    </section>
  )
}
