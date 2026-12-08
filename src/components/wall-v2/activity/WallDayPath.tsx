import { celebrates, type WallDayRow } from '@/lib/wall/activity/wallDay'
import type { FamilyMember } from '@/types/family'
import { createElement } from 'react'
import { Cake, Clock, Utensils } from 'lucide-react'
import { itemIcon } from '@/lib/today/itemIcon'
import { arcPath, nowAmong, placeStops, pointAt } from '@/components/today-picture/sunPath'

/**
 * The household's day as the sun's path across the wall's sky, drawn as the
 * picture Today draws it (Scott, 2026-12-04: "make it look a lot like the
 * new today page, just formatted for the specific size of the touch
 * screen"): each timed thing a disc with its icon and its time, nothing
 * else, so the sky stays a picture and the words live on the sheet below.
 * A birthday or an evening out is bigger, in the accent. What has passed fades; an orange dot is now. Each stop still opens its row.
 */
export function WallDayPath({ rows, now, showNow, members, onTapRow }: {
  rows: WallDayRow[]
  now: Date
  showNow: boolean
  members: FamilyMember[]
  onTapRow: (id: string) => void
}) {
  const timed = rows.filter((r) => r.startsAt != null)
  // A day with nothing on the clock still has its sun; a blank night doesn't.
  if (!timed.length && !showNow) return null
  const stops = placeStops(timed.map((r) => ({ item: r, at: new Date(r.startsAt!) })))
  const nowPoint = showNow ? pointAt(nowAmong(stops, (r) => new Date(r.startsAt!), now)) : null
  const firstName = (id: string) => members.find((m) => m.id === id)?.name.split(' ')[0]
  return (
    <section className="kp-path" aria-label="The day">
      <svg viewBox="0 0 1000 300" preserveAspectRatio="none" className="kp-path-svg" aria-hidden="true">
        <path d={arcPath(1000, 300)} className="kp-path-line" vectorEffect="non-scaling-stroke" />
      </svg>
      {nowPoint && <span className="kp-now" style={{ left: `${nowPoint.x * 100}%`, top: `${nowPoint.y * 100}%` }} aria-hidden="true" />}
      {stops.map(({ item: r, x, y, labelAbove }) => {
        const who = r.owners.map(firstName).filter(Boolean).join(' & ')
        const time = new Date(r.startsAt!).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/, '')
        return (
          <button key={r.id} type="button" className={`kp-stop is-${r.kind}${r.past && !r.open ? ' is-past' : ''}${r.now ? ' is-now' : ''}${r.special ? ' is-special' : ''}`}
            style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
            onClick={() => onTapRow(r.id)}
            aria-label={`${r.title}, ${r.time}${who ? `, ${who}` : ''}`}>
            <span className="kp-disc">{createElement(celebrates(r.title) ? Cake : r.dinner ? Utensils : itemIcon(r.title) ?? Clock, { size: 30, strokeWidth: 1.7, 'aria-hidden': true })}</span>
            <span className={`kp-label${labelAbove ? ' is-above' : ''}`}>{time}</span>
          </button>
        )
      })}
    </section>
  )
}
