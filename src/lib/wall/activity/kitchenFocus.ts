import { isMeal, planTime, type KitchenDay, type KitchenStep } from './kitchenDay'
import type { OverviewCalendar } from './overview'

export const minuteOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes()
const normal = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

// The optional second and third phrases are a detail and a wall-only reminder.
// A plain activity still works without any formatting.
export function parts(step: KitchenStep) {
  const [title, sub = '', reminder = ''] = step.name.split(/\s+·\s+/)
  return { title, sub, reminder }
}

function supper(step: KitchenStep | undefined, fallback?: string) {
  const name = step?.name.replace(/^(?:eat |have )?(?:family )?(?:dinner|supper)\s*[·:–—-]?\s*/i, '') || fallback
  if (!name) return null
  const [title, ...rest] = name.split(/,\s*|\s+·\s+/)
  const side = rest.join(', ').replace(/\s+and\s+/i, ' & ')
  return { title, sub: side.charAt(0).toUpperCase() + side.slice(1) }
}

export function kitchenFocus(day: KitchenDay | null | undefined, calendar: OverviewCalendar, now: Date, dinner?: string, calendarDown = false) {
  const min = minuteOfDay(now)
  const items = day?.items ?? []
  const meal = items.find(isMeal)
  const tonight = supper(meal, dinner)
  const steps = items.filter(x => !x.parallel)
  const current = steps.find(x => x.time <= min && min < x.time + x.len)
  const next = steps.find(x => x.time > min)
  const slots = items.filter(x => x.calendar && !isMeal(x))
  const events = slots.map(x => ({
    ...parts(x), time: x.time, past: x.time + x.len <= min,
    label: planTime(x.time) + (x.len >= 90 ? ' – ' + planTime(x.time + x.len) : ''),
  }))
  for (const row of calendar.timed) {
    const time = minuteOfDay(new Date(row.at))
    const target = normal(row.title)
    // Respect an explicit family time correction. Keep unrelated meetings,
    // including simultaneous ones. A departure may share the old event start.
    const matches = slots.filter(x => normal(parts(x).title) === target)
    if (matches.some(x => x.time === time) || (matches.length === 1 &&
      calendar.timed.filter(r => normal(r.title) === target).length === 1)) continue
    if (slots.some(x => x.time === time && /^(leave|depart)\b/i.test(x.name)) &&
      slots.some(x => x.time > time && x.time <= time + 60 &&
        parts(x).title.toLowerCase().split(/\s+/).some(w => w.length >= 5 && target.includes(w)))) continue
    if (tonight && (target === normal(tonight.title) || target === normal(dinner ?? '') || /^(dinner|supper)$/i.test(row.title))) continue
    events.push({ time, label: row.time + (row.end ? ' – ' + row.end : ''), title: row.title,
      sub: row.sub ?? '', past: row.past, reminder: '' })
  }
  events.sort((a, b) => a.time - b.time)
  const remaining = events.filter(x => !x.past)
  const upcoming = !current || (current.calendar && !!next && !!parts(next).reminder)
  const focus = upcoming ? next : current
  const after = focus && steps.find(x => x.time > focus.time)
  const event = remaining[0]
  const title = focus ? (isMeal(focus) ? 'Dinner' : parts(focus).title) : event?.title
  const detail = focus ? (isMeal(focus) ? tonight?.title : parts(focus).sub) : event?.sub
  const when = focus ? focus.time : event?.time
  const active = focus ? !upcoming : event && event.time <= min
  const headline = title && !active && when !== undefined && title.length <= 14 && !(focus && isMeal(focus))
    ? title + ' at ' + planTime(when) : title
  const label = active ? (focus && !isMeal(focus) ? 'Now  ·  Until ' + planTime(focus.time + focus.len) : 'Now')
    : title ? 'Up next' + (headline === title && when !== undefined && !(focus && isMeal(focus)) ? '  ·  ' + planTime(when) : '') : 'Today'
  return { events, remaining, tonight, label, headline: headline || (calendarDown ? 'Check the calendar' : 'No more plans'), detail,
    reminder: focus && parts(focus).reminder, when, after: active ? after : undefined,
    timeline: [...items.filter(x => !x.calendar && !isMeal(x)).map(x => ({
      ...parts(x), time: x.time, past: x.time + x.len <= min, label: planTime(x.time)
    })), ...events].sort((a, b) => a.time - b.time) }
}
