// The wall's day, told the way the iPhone's Today tells it (DayStops.swift,
// version 2): dinner is a stop of the day with its time, a birthday or an
// evening out is marked, and a flight reads as the person it carries.
// Pure: the sheet's cards and the sky's path both draw these rows.
import type { FamilyMember } from '@/types/family'
import { wallClock, type WallTodayRow } from '@/lib/wall/wallMomentsModel'

/** Dinner's row: it opens the Dinner place, not an item. */
export const DINNER_ROW = 'kiosk-dinner'

export type WallDayRow = WallTodayRow & {
  /** A birthday or an evening out: drawn in the accent, and wider. */
  special?: boolean
  dinner?: boolean
}

const HOUR = 3_600_000

/** A birthday, not the errand before it ("Buy birthday present"). */
export function celebrates(title: string): boolean {
  return /\bbirthday\b/i.test(title) && !/\b(prep|gift|present|buy|plan|card|shop)/i.test(title)
}
const eatingOut = (title: string) => /^out\b|\bdate night\b|\beat(ing)? out\b/i.test(title)

/** "Flight to Baltimore (WN 1717)" → "Iris flies to Baltimore"; in the air
 *  what matters is the landing: "Iris lands in Baltimore", at that time. */
function flight(r: WallTodayRow, members: FamilyMember[], now: Date): WallTodayRow {
  const m = r.title.match(/^flight to ([^(]+?)\s*(?:\(([^)]+)\))?\s*$/i)
  if (!m) return r
  const who = r.owners.map((id) => members.find((x) => x.id === id)?.name.split(' ')[0]).filter(Boolean)
  const many = who.length > 1
  const name = who.join(' & ')
  const sub = [m[2], r.sub ? `from ${r.sub}` : null].filter(Boolean).join(' · ') || null
  const inAir = r.startsAt != null && r.endsAt != null && r.startsAt <= now.getTime() && r.endsAt > now.getTime()
  if (inAir) return { ...r, title: name ? `${name} ${many ? 'land' : 'lands'} in ${m[1]}` : `Landing in ${m[1]}`, sub, time: wallClock(new Date(r.endsAt!)), end: null, startsAt: r.endsAt }
  return { ...r, title: name ? `${name} ${many ? 'fly' : 'flies'} to ${m[1]}` : `Flight to ${m[1]}`, sub, end: null }
}

export function wallDayRows(rows: WallTodayRow[], o: {
  now: Date
  members: FamilyMember[]
  dinner?: { title: string; at?: number | null } | null
  /** Dinner's usual time (minutes after midnight), when the plan has none. */
  dinnerMin: number
}): WallDayRow[] {
  const day: WallDayRow[] = rows.map((r) => ({ ...flight(r, o.members, o.now), special: r.kind === 'event' && celebrates(r.title) }))
  if (!o.dinner) {
    // No meal planned, but "Dinner at Grandma's" on the calendar is dinner.
    const from = (r: WallDayRow, h: number) => r.startsAt != null && new Date(r.startsAt).getHours() >= h
    const out = day.find((r) => r.kind === 'event' && ((from(r, 16) && /\b(dinner|supper)\b/i.test(r.title)) || (r.special && from(r, 17))))
    return out ? day.map((r) => (r === out ? { ...r, dinner: true } : r)) : day
  }
  const { title } = o.dinner
  const at = o.dinner.at ?? new Date(o.now).setHours(Math.floor(o.dinnerMin / 60), o.dinnerMin % 60, 0, 0)
  const t = o.now.getTime()
  // The meal calendar's own event is this same dinner: say it once.
  const same = (r: WallDayRow) => r.kind === 'event' && r.startsAt != null && Math.abs(r.startsAt - at) <= HOUR
    && (/\b(dinner|supper)\b/i.test(r.title) || r.title.trim().toLowerCase() === title.trim().toLowerCase())
  const special = celebrates(title) || eatingOut(title)
  const dinner: WallDayRow = {
    id: DINNER_ROW, kind: 'event', time: wallClock(new Date(at)), end: null, title, sub: special ? null : 'Dinner', owners: [],
    past: at + HOUR <= t, now: at <= t + 45 * 60_000 && at + HOUR > t, startsAt: at, endsAt: at + HOUR, special, dinner: true,
  }
  return [...day.filter((r) => !same(r)), dinner].sort((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0))
}
