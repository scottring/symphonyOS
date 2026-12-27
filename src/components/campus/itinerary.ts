import { z } from 'zod'

// This is also the Mac → iPhone exchange format. Only plain text and checkmarks
// cross that boundary. No account tokens, file paths or app-specific actions.
const label = z.string().trim().min(1).max(1000)
const text = z.string().max(16000)
const plan = z
  .object({
    format: z.literal('symphony-trip-1'),
    title: label,
    first: z.iso.date(),
    last: z.iso.date(),
    hotel: text,
    when: z.iso.datetime({ offset: true }),
    schedule: z.array(z.object({ day: label, time: text, title: label, details: text })).max(500),
    list: z.array(z.object({ id: label, title: label, group: label, details: text, done: z.boolean() })).max(300),
  })
  .refine((t) => t.first <= t.last && Date.parse(t.last) - Date.parse(t.first) < 90 * 86400000)
  .refine((t) => new Set(t.list.map((i) => i.id)).size === t.list.length)
export type Trip = z.infer<typeof plan>
export type Stop = Trip['schedule'][number]
export type Item = Trip['list'][number]

export function dates(t: Pick<Trip, 'first' | 'last'>) {
  const days = []
  for (let ms = Date.parse(t.first); ms <= Date.parse(t.last) && days.length < 90; ms += 86400000) {
    days.push(new Date(ms).toISOString().slice(0, 10))
  }
  return days
}
export function dayLabel(date: string, short = false) {
  return new Date(date + 'T12:00Z').toLocaleDateString('en-US', {
    weekday: short ? 'short' : 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}
export function minutes(time: string) {
  const m = /^(\d{1,2}):(\d{2})\s*([ap]m)?/i.exec(time)
  if (!m) return Infinity
  const hour = m[3] ? (+m[1] % 12) + (m[3].toLowerCase() === 'pm' ? 12 : 0) : +m[1]
  return hour * 60 + +m[2]
}
export function parseTrip(input: string): Trip {
  if (new TextEncoder().encode(input).length > 512000) throw Error('Itinerary too large')
  const t = plan.parse(JSON.parse(input))
  const allowed = new Set(dates(t).map((d) => dayLabel(d)))
  if (t.schedule.some((s) => !allowed.has(s.day))) throw Error('Stop outside trip')
  return t
}
export const tripKey = (user: string) => 'symphony.travel.v1:' + user

export function writeTrip(storage: Storage, user: string, previous: string | null, next: Trip | null) {
  const key = tripKey(user)
  if (storage.getItem(key) !== previous) throw Error('changed')
  if (!next) {
    storage.removeItem(key)
    return null
  }
  const raw = JSON.stringify(parseTrip(JSON.stringify({ ...next, when: new Date().toISOString() })))
  storage.setItem(key, raw)
  return raw
}
export function keepChecks(trip: Trip, before: Trip | null) {
  if (!before || before.first !== trip.first || before.last !== trip.last || before.title !== trip.title)
    return trip
  const list = trip.list.map((row) =>
    before.list.some((p) => p.done && p.id === row.id && p.title === row.title && p.group === row.group)
      ? { ...row, done: true }
      : row,
  )
  return { ...trip, list }
}

// Retain the source index so editing a sorted row updates the right stop.
export function orderedStops(trip: Trip, date: string) {
  const label = dayLabel(date)
  return trip.schedule.map((s, i) => ({ ...s, i }))
    .filter(s => s.day === label)
    .sort((a, b) => minutes(a.time) - minutes(b.time))
}
