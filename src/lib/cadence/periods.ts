// src/lib/cadence/periods.ts
//
// Pure period math for the horizon rungs: what period a horizon is in right
// now ("July 2026", "Summer 2026" — seasons per the household's configured boundaries), how far through it we are ("Day 8 of 31"),
// and the rung's neighbors on the rhythm spine (for the cascade rail). Shared
// by HorizonView and the cadence sessions so labels/tokens never drift apart.

import { type HorizonId } from '@/lib/today/horizons'
import { readCadenceConfig, weekStartAnchor } from '@/lib/cadence/config'

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
import { readSeasons, seasonStartFor } from '@/lib/cadence/seasons'

/** The configured season names, in calendar order. Used to be the fixed
 *  meteorological four; now whatever the household set in Settings. */
export function seasonNames(): string[] {
  return readSeasons().map((s) => s.name)
}

/** Index 0–3 of the configured season containing `d`. */
export function seasonIndex(d: Date): number {
  const seasons = readSeasons()
  const start = seasonStartFor(d, seasons)
  const idx = seasons.findIndex((b) => b.month - 1 === start.getMonth() && b.day === start.getDate())
  return idx < 0 ? 0 : idx
}

/** First day (midnight) of the configured season containing `now`. */
export function seasonStart(now: Date): Date {
  return seasonStartFor(now, readSeasons())
}

/** The human name of the period a horizon rung is currently in. Someday is
 *  timeless → null. Today is its date; week names its start day. */
export function periodLabel(horizon: HorizonId, now: Date = new Date()): string | null {
  switch (horizon) {
    case 'today':
      return now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
    case 'week': {
      const anchor = weekStartAnchor(now, readCadenceConfig().weekStartsOn)
      return `Week of ${anchor.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
    }
    case 'month':
      return `${MONTH_NAMES[now.getMonth()]} ${now.getFullYear()}`
    case 'season':
      return `${seasonNames()[seasonIndex(now)]} ${seasonStart(now).getFullYear()}`
    case 'year':
      return `${now.getFullYear()}`
    case 'someday':
      return null
  }
}
