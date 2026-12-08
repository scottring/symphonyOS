// What the kept school digests still ask of us, soonest first, for the wall's
// Home (Scott, 2026-12-08: "we need to easily see … what the relevant school
// digest information is"). The newest digest alone loses Thursday's craft
// fair by Monday, so this reads two weeks of them: a thing stays until its
// day has passed. PURE: `now` comes in.
import type { SchoolDigest } from '@/lib/schoolDigest/schoolDigests'
import { whenDay } from './schoolPage'

export interface SchoolAhead {
  title: string
  /** "Today", "Tomorrow", "Thu 3:30", "By Fri", "Dec 17"; "Soon" when no day was given. */
  when: string
  /** Days from today; null when no day was given. */
  inDays: number | null
  optional: boolean
}

const DAY = 86_400_000
/** How far back a dated item is still looked for, and an undated one. */
const KEEP_DAYS = 14
const UNDATED_DAYS = 3

const noon = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12)
const words = (t: string) => new Set((t.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).filter((w) => w.length > 3))

/** The same thing said twice: two classes' copies, or next day's reminder. */
export function sameSchoolThing(a: string, b: string): boolean {
  const x = words(a), y = words(b)
  const small = Math.min(x.size, y.size)
  if (!small) return a.trim().toLowerCase() === b.trim().toLowerCase()
  return [...x].filter((w) => y.has(w)).length / small >= 0.6
}

export function schoolDayLabel(day: Date, now: Date, when = ''): string {
  const n = Math.round((noon(day).getTime() - noon(now).getTime()) / DAY)
  const name = n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 7 ? day.toLocaleDateString('en-US', { weekday: 'short' }) : day.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  if (/^\s*(by|before)\b/i.test(when)) return n > 1 ? `By ${name}` : name
  const at = when.match(/\b\d{1,2}:\d{2}\b/)?.[0]
  return at && n > 1 && n < 7 ? `${name} ${at}` : name
}

/** Soonest first; something optional waits behind what's due around then. */
export const schoolOrder = (a: { inDays: number | null; optional?: boolean }) => (a.inDays ?? 30) + (a.optional ? 3 : 0)

export function schoolAhead(digests: readonly SchoolDigest[], now: Date): SchoolAhead[] {
  const out: SchoolAhead[] = []
  for (const d of digests) {
    const [y, m, day] = d.date.split('-').map(Number)
    const written = new Date(y, m - 1, day, 12)
    const age = Math.round((noon(now).getTime() - written.getTime()) / DAY)
    if (!(age >= 0 && age <= KEEP_DAYS)) continue
    for (const t of d.sections.flatMap((s) => s.toDo)) {
      const when = t.when ?? ''
      // "Next Thursday" could be either one: no day is better than a wrong one.
      const on = when && !/\bnext\b/i.test(when) ? whenDay(when, written) : null
      const inDays = on ? Math.round((noon(on).getTime() - noon(now).getTime()) / DAY) : null
      if (inDays == null ? age > UNDATED_DAYS : inDays < 0) continue
      const item: SchoolAhead = { title: t.title, when: on ? schoolDayLabel(on, now, when) : 'Soon', inDays, optional: /\boptional\b|\bif you\b/i.test(`${t.title} ${when}`) }
      const twin = out.findIndex((o) => sameSchoolThing(o.title, t.title) && (o.inDays === inDays || o.inDays == null || inDays == null))
      if (twin === -1) out.push(item)
      else if (out[twin].inDays == null && inDays != null) out[twin] = item
    }
  }
  return out.sort((a, b) => schoolOrder(a) - schoolOrder(b))
}
