export interface KitchenStep { time: number; len: number; name: string; calendar?: true; parallel?: true }
export interface KitchenDay { date: string; revision: number; items: KitchenStep[] }

// Accept only the shape published explicitly for the wall. No project, note,
// calendar source, or draft field is ever part of this feed.
export function kitchenDay(input: unknown, date: string): KitchenDay | null {
  if (!input || typeof input !== 'object') return null
  const day = input as KitchenDay
  if (day.date !== date || !Number.isSafeInteger(day.revision) || day.revision < 1 ||
    Object.keys(day).length !== 3 || !Array.isArray(day.items) || day.items.length > 64) return null
  let last = 0, end = 0
  for (const row of day.items) {
    if (!row || typeof row !== 'object' || Object.keys(row).some(k => !['time', 'len', 'name', 'calendar', 'parallel'].includes(k))) return null
    const { time, len, name, calendar, parallel } = row
    if (!Number.isInteger(time) || !Number.isInteger(len) || time < last || len < 1 || time + len > 1440 ||
      typeof name !== 'string' || !name.trim() || name.length > 105 ||
      (calendar !== undefined && calendar !== true) || (parallel !== undefined && (parallel !== true || !calendar)) ||
      (!parallel && time < end)) return null
    last = time
    if (!parallel) end = time + len
  }
  return day
}

export function planTime(t: number) {
  return (Math.floor(t / 60) % 12 || 12) + ':' + String(t % 60).padStart(2, '0')
}

export function isMeal(step: KitchenStep) {
  return /^(?:(?:eat |have )?(?:family )?dinner|supper)\b(?! (?:prep(?:aration)?|clean[ -]?up|dishes|chores|shopping|planning|reservation|with|at)\b)/i.test(step.name)
}
// Apply an approved time only to an unambiguous calendar match. A suffix
// after a separator may describe the plan, but is never a calendar title.
const key = (title: string) => title.trim().toLowerCase().replace(/\s+/g, '')
export function calendarSlot(day: KitchenDay, title: string) {
  const target = key(title)
  if (!target) return
  const slots = day.items.filter(row => row.calendar && !row.parallel && !isMeal(row)
    && key(row.name.split(/\s+[·–—-]\s+/)[0]) === target)
  if (slots.length === 1) return slots[0]
}
