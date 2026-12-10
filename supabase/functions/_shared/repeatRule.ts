// Repeating items for the Claude connector (Scott, 2026-12-10: weekly
// skating went in as one task per Tuesday and the later ones slipped).
//
// In Symphony a repeating item is a ROUTINE: one row with a recurrence rule,
// and each day it comes up is its own occurrence (actionable_instances), so
// ticking one off never ends the series. This module turns a plain "repeat"
// (daily, weekdays, weekly on chosen days, monthly, optional end date or
// count) into the app's RecurrencePattern, and answers "does it come up on
// this day" for those shapes.
//
// occursOn mirrors src/lib/routineUtils.ts matchesRecurrenceForDate for the
// shapes this module writes; repeatRule.test.ts holds them side by side. An
// edge function cannot import from src/, so the rule lives twice. Shapes the
// app makes that this module does not write (weekend, quarterly, positions,
// after-completion) answer null: "not worked out here", never a guess.
//
// Pure and dependency-free so Deno and Node both load it.

export type RepeatFrequency = 'daily' | 'weekdays' | 'weekly' | 'monthly'

export interface RepeatInput {
  frequency: RepeatFrequency
  /** Weekly: which days ('mon', 'tuesday', 'Tue' all work). */
  days?: string[]
  /** Monthly: the day of the month (29–31 fall back to the month's last day). Defaults to the start day's date. */
  day_of_month?: number
  /** Daily or weekly: every N days or weeks. Default 1. */
  every?: number
  /** First day it can come up, YYYY-MM-DD. Default today. */
  starts_on?: string
  /** Last day it can come up, YYYY-MM-DD, inclusive. */
  ends_on?: string
  /** Stop after this many occurrences (stored as the last one's date). */
  times?: number
}

/** The app's stored rule (src/types/actionable.ts RecurrencePattern), as far as this module writes it. */
export interface StoredPattern {
  type: string
  days?: string[]
  day_of_month?: number
  interval?: number
  start_date?: string
  end_date?: string
  [key: string]: unknown
}

export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri']
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const YMD = /^\d{4}-\d{2}-\d{2}$/

/** How far ahead a count is looked for: past this, "times" is refused rather than guessed. */
const MAX_LOOKAHEAD_DAYS = 3 * 366

export function isYmd(s: unknown): s is string {
  if (typeof s !== 'string' || !YMD.test(s)) return false
  const d = new Date(`${s}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/** 'Tuesday', 'tue', ' TUE ' → 'tue'; anything else → null. */
export function dayKey(s: string): string | null {
  const k = s.trim().toLowerCase().slice(0, 3)
  return (DAY_KEYS as readonly string[]).includes(k) ? k : null
}

function utcOf(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

export function addDays(ymd: string, n: number): string {
  const d = utcOf(ymd)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

function daysBetween(from: string, to: string): number {
  return Math.round((utcOf(to).getTime() - utcOf(from).getTime()) / 86_400_000)
}

/** The plain repeat as the app's rule, or the reason it can't be one. */
export function toPattern(input: RepeatInput, today: string): { pattern: StoredPattern } | { error: string } {
  const start = input.starts_on ?? today
  if (!isYmd(start)) return { error: 'starts_on must be a real date, YYYY-MM-DD' }
  if (input.ends_on !== undefined && !isYmd(input.ends_on)) return { error: 'ends_on must be a real date, YYYY-MM-DD' }
  if (input.ends_on && input.times) return { error: 'give ends_on or times, not both' }
  if (input.ends_on && input.ends_on < start) return { error: 'ends_on is before starts_on' }
  if (input.times !== undefined && (!Number.isInteger(input.times) || input.times < 1)) return { error: 'times must be a whole number, 1 or more' }
  const every = input.every ?? 1
  if (!Number.isInteger(every) || every < 1 || every > 52) return { error: 'every must be a whole number from 1 to 52' }

  let pattern: StoredPattern
  switch (input.frequency) {
    case 'daily':
      pattern = { type: 'daily' }
      break
    case 'weekdays':
      if (every > 1) return { error: 'every is for daily or weekly; weekdays repeats each week' }
      pattern = { type: 'weekly', days: [...WEEKDAYS] }
      break
    case 'weekly': {
      const given = input.days?.length ? input.days : [DAY_KEYS[utcOf(start).getUTCDay()]]
      const keys = new Set<string>()
      for (const d of given) {
        const k = dayKey(d)
        if (!k) return { error: `"${d}" is not a day of the week` }
        keys.add(k)
      }
      pattern = { type: 'weekly', days: DAY_KEYS.filter((k) => keys.has(k)) }
      break
    }
    case 'monthly': {
      if (every > 1) return { error: 'every is for daily or weekly; monthly repeats each month' }
      const dom = input.day_of_month ?? utcOf(start).getUTCDate()
      if (!Number.isInteger(dom) || dom < 1 || dom > 31) return { error: 'day_of_month must be 1 to 31' }
      pattern = { type: 'monthly', day_of_month: dom }
      break
    }
    default:
      return { error: 'frequency must be daily, weekdays, weekly or monthly' }
  }
  if (every > 1) pattern.interval = every
  pattern.start_date = start

  if (input.ends_on) pattern.end_date = input.ends_on
  if (input.times) {
    const last = nthOccurrence(pattern, input.times)
    if (!last) return { error: `couldn't find ${input.times} occurrences within three years; give ends_on instead` }
    pattern.end_date = last
  }
  if (!nthOccurrence(pattern, 1)) return { error: 'that repeat never comes up between starts_on and ends_on' }
  return { pattern }
}

/** Is this day (YYYY-MM-DD) inside the series? Same rule as routineUtils withinSeries. */
export function withinSeries(p: StoredPattern, ymd: string): boolean {
  const start = p.type === 'since_last' ? undefined : (typeof p.start_date === 'string' ? p.start_date.slice(0, 10) : undefined)
  const end = typeof p.end_date === 'string' ? p.end_date.slice(0, 10) : undefined
  if (start && ymd < start) return false
  if (end && ymd > end) return false
  return true
}

/**
 * Does the rule come up on this day? true/false for daily, weekly and
 * monthly-by-date (the shapes toPattern writes); null for any other shape.
 */
export function occursOn(p: StoredPattern | null | undefined, ymd: string): boolean | null {
  if (!p || typeof p !== 'object') return null
  const supported = p.type === 'daily' || p.type === 'weekly'
    || (p.type === 'monthly' && typeof p.day_of_month === 'number' && p.week_of_month == null && p.day_of_week == null)
  if (!supported) return null
  if (!withinSeries(p, ymd)) return false
  const interval = typeof p.interval === 'number' ? p.interval : 1
  const anchor = typeof p.start_date === 'string' && isYmd(p.start_date.slice(0, 10)) ? p.start_date.slice(0, 10) : null
  const d = utcOf(ymd)
  switch (p.type) {
    case 'daily':
      if (interval > 1 && anchor) {
        const diff = daysBetween(anchor, ymd)
        return diff >= 0 && diff % interval === 0
      }
      return true
    case 'weekly':
      if (interval > 1 && anchor) {
        const weeks = Math.floor(daysBetween(anchor, ymd) / 7)
        if (weeks < 0 || weeks % interval !== 0) return false
      }
      return Array.isArray(p.days) && p.days.includes(DAY_KEYS[d.getUTCDay()])
    case 'monthly': {
      const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
      return Math.min(p.day_of_month as number, lastDay) === d.getUTCDate()
    }
  }
  return null
}

/** The date of the Nth time it comes up from its start (1 = first), or null. */
export function nthOccurrence(p: StoredPattern, n: number): string | null {
  const start = typeof p.start_date === 'string' ? p.start_date.slice(0, 10) : null
  if (!start || !isYmd(start)) return null
  let seen = 0
  for (let i = 0; i <= MAX_LOOKAHEAD_DAYS; i++) {
    const day = addDays(start, i)
    if (typeof p.end_date === 'string' && day > p.end_date.slice(0, 10)) return null
    if (occursOn(p, day)) {
      seen++
      if (seen === n) return day
    }
  }
  return null
}

/** Up to `count` days it comes up, from `from` onward (inside the series). */
export function nextOccurrences(p: StoredPattern, from: string, count: number): string[] {
  const out: string[] = []
  for (let i = 0; i <= MAX_LOOKAHEAD_DAYS && out.length < count; i++) {
    const day = addDays(from, i)
    if (typeof p.end_date === 'string' && day > p.end_date.slice(0, 10)) break
    if (occursOn(p, day)) out.push(day)
  }
  return out
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

/** "Tue, Dec 29" */
export function dayWords(ymd: string): string {
  const d = utcOf(ymd)
  return `${DAY_NAMES[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`
}

/** The rule in plain words, for Claude to say back: "Every Tue from Tue, Dec 1 until Tue, Dec 29". */
export function describePattern(p: StoredPattern | null | undefined): string {
  if (!p || typeof p !== 'object') return 'No repeat rule'
  const interval = typeof p.interval === 'number' && p.interval > 1 ? p.interval : 1
  let rule: string
  switch (p.type) {
    case 'daily':
      rule = interval > 1 ? `Every ${interval} days` : 'Every day'
      break
    case 'weekly': {
      const days = Array.isArray(p.days) ? p.days : []
      const names = days.map((k) => DAY_NAMES[(DAY_KEYS as readonly string[]).indexOf(k)]).filter(Boolean)
      const which = days.join(',') === WEEKDAYS.join(',') ? 'weekday' : names.join(', ') || 'week'
      rule = interval > 1 ? `Every ${interval} weeks on ${which}` : `Every ${which}`
      break
    }
    case 'monthly':
      rule = typeof p.day_of_month === 'number' ? `Monthly on the ${ordinal(p.day_of_month)}` : 'Monthly'
      break
    default:
      rule = `Repeats (${String(p.type)}; set in the app)`
  }
  const start = typeof p.start_date === 'string' && isYmd(p.start_date.slice(0, 10)) ? ` from ${dayWords(p.start_date.slice(0, 10))}` : ''
  const end = typeof p.end_date === 'string' && isYmd(p.end_date.slice(0, 10)) ? ` until ${dayWords(p.end_date.slice(0, 10))}` : ''
  return `${rule}${start}${end}`
}
