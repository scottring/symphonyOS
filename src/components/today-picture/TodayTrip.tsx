import { DayViewButton } from '../campus/NewYorkDay'
import { minutes, orderedStops } from '../campus/itinerary'
import { newYorkDate } from '../campus/newYorkRoute'
import { useEffect, useState } from 'react'
import { useNewYorkPlan } from './useNewYorkPlan'

export function TodayTrip({ user, date }: { user: string; date: string }) {
  const plan = useNewYorkPlan(user)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])
  if (!plan || date < plan.first || date > plan.last) return null
  const stops = orderedStops(plan, date)
  if (!stops.length) return null
  const current = date === newYorkDate(now)
    ? minutes(now.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }))
    : -1
  const upcoming = stops.filter(s => minutes(s.time.split(/\s+[–—-]\s+/).pop()!) >= current)
  return <div className="sentry-block flex w-full items-center gap-3 border-t border-white/20 pt-2">
    <ol className="min-w-0 flex-1" aria-label="New York itinerary">
      {!upcoming.length && <li>View the full day</li>}
      {upcoming.slice(0, 2).map(s => <li key={s.i} className="flex gap-2">
        <time className="shrink-0 text-[#ffdfab]">{s.time.split(/\s+[–—-]\s+/)[0] || 'Flexible'}</time>
        <span className="truncate">{s.title}</span>
      </li>)}
    </ol>
    <DayViewButton fromToday key={date} trip={plan} date={date} />
  </div>
}
