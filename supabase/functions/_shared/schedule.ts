// ── Scheduling normalization ───────────────────────────────────────
// The Today view buckets by the app's timezone (America/New_York). An
// all-day task must be stored at LOCAL midnight expressed in UTC (e.g.
// 2026-06-06 -> 2026-06-06T04:00:00Z in EDT) or it shifts to the wrong day.
//
// Its own module (rather than living in index.ts) so it can be tested without
// importing the whole Deno edge function. The app has a parallel helper for
// the same hazard in src/lib/scheduledFor.ts (browser-local); the MCP tools
// use toAppTime below, since edge functions run on UTC.
export const APP_TZ = 'America/New_York'

export function etOffsetMinutes(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number)
  const utcNoon = new Date(Date.UTC(y, m - 1, d, 12))
  const name = new Intl.DateTimeFormat('en-US', { timeZone: APP_TZ, timeZoneName: 'shortOffset' })
    .formatToParts(utcNoon).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT-5'
  const mt = name.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/)
  if (!mt) return -300
  const sign = mt[1] === '-' ? -1 : 1
  return sign * (parseInt(mt[2]) * 60 + (mt[3] ? parseInt(mt[3]) : 0))
}

/** Minutes east of UTC for APP_TZ at one instant. */
function offsetAtMs(ms: number): number {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: APP_TZ, timeZoneName: 'shortOffset' })
    .formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT-5'
  const mt = name.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/)
  if (!mt) return -300
  return (mt[1] === '-' ? -1 : 1) * (parseInt(mt[2]) * 60 + (mt[3] ? parseInt(mt[3]) : 0))
}

/** UTC ms of a local wall-clock time (date + "HH:MM[:SS]"). Uses the offset
 *  in force at that instant, not at noon: on the spring-forward day midnight
 *  is still EST though noon is EDT. */
function localWallMs(dateStr: string, time = '00:00:00'): number {
  const wall = Date.parse(`${dateStr}T${time}Z`)
  if (Number.isNaN(wall)) return NaN
  const guess = wall - etOffsetMinutes(dateStr) * 60000
  return wall - offsetAtMs(guess) * 60000
}

/** Resolve scheduled_for + is_all_day + bucket from raw tool input. */
export function normalizeSchedule(
  scheduledFor: unknown,
  isAllDay: unknown,
): { scheduled_for: string | null; is_all_day: boolean; bucket: string } {
  if (!scheduledFor || typeof scheduledFor !== 'string') {
    return { scheduled_for: null, is_all_day: isAllDay === true, bucket: 'inbox' }
  }
  const hasTime = /T\d{2}:\d{2}/.test(scheduledFor)
  // A value with no time IS all-day — the caller does not get a say, because
  // there is no time for it to be not-all-day about. Trusting `is_all_day:
  // false` on a date-only string used to skip BOTH conversion branches below
  // (one needs allDay, the other needs a time), so the raw "2026-09-03" went
  // to Postgres and was read as UTC midnight = Sept 2, 8pm EDT. A task
  // scheduled for today landed on yesterday's page, and once yesterday
  // expired it was reachable from no screen at all.
  const allDay = hasTime ? isAllDay === true : true
  const sf = toAppTime(scheduledFor)
  return { scheduled_for: sf, is_all_day: allDay, bucket: 'timed' }
}

/** The UTC instants bounding one local calendar day [start, end), for
 *  filtering timestamps by the day a person means (not the UTC date). */
export function localDayBounds(ymd: string): { start: string; end: string } {
  const at = (d: string) => new Date(localWallMs(d)).toISOString()
  const next = new Date(Date.parse(`${ymd}T12:00:00Z`) + 86400000).toISOString().slice(0, 10)
  return { start: at(ymd), end: at(next) }
}

/** Today's date (YYYY-MM-DD) where the person is, not in UTC. */
export function localToday(now: Date = new Date(), timeZone: string = APP_TZ): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/** A scheduled_for value as the UTC instant the household means. A date-only
 *  day becomes Eastern midnight; a time with no offset ("3pm" to the model)
 *  is read as Eastern wall-clock time; anything else passes through. Edge
 *  functions run on UTC, so server-local Date methods can't be used here. */
export function toAppTime<T>(value: T): T | string {
  if (typeof value !== 'string' || value === '') return value
  const dateStr = value.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return value
  const hasTime = /T\d{2}:\d{2}/.test(value)
  if (!hasTime) {
    const ms = localWallMs(dateStr)
    return Number.isNaN(ms) ? value : new Date(ms).toISOString()
  }
  if (/(?:Z|[+-]\d{2}:?\d{2})$/.test(value)) return value
  const utcMs = localWallMs(dateStr, value.slice(11))
  return Number.isNaN(utcMs) ? value : new Date(utcMs).toISOString()
}
