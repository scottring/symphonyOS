import { minutes, orderedStops, type Trip } from '../campus/itinerary'
import { nycTrip } from './nycTrip'

export const trainDeparture = (back: boolean) => back ? 15 * 60 + 4 : nycTrip.departs

export function stationTarget(plan: Trip | null, back: boolean) {
  if (!plan) return
  const departure = trainDeparture(back)
  const station = back ? /^Be at (?:New York )?Moynihan(?: Train Hall)?$/i : /^Be at Baltimore Penn(?: Station)?$/i
  const targets = orderedStops(plan, back ? plan.last : plan.first)
    .filter(s => station.test(s.title.trim()))
    .map(s => minutes(s.time))
    .filter(t => t < departure && departure - t <= 120)
  return targets[0]
}

export function travelAgenda(plan: Trip | null, day: number) {
  const stops = plan ? orderedStops(plan, '2026-12-' + day) : []
  const back = day === 27
  if ((back || day === 24) && !stops.some(s =>
    (back ? /\b(?:Train|Amtrak)\s*#?87\b/i : /\b(?:Train|Amtrak)\s*#?176\b/i).test(s.title))) {
    stops.push({ i: -1, day: '', details: '', time: back ? '3:04 PM' : '4:08 PM',
      title: back ? 'Train 87 to Baltimore' : 'Train 176 to New York' })
    stops.sort((a, b) => minutes(a.time) - minutes(b.time))
  }
  return stops
}
