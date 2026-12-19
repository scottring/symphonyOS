// Reads everything relevant to one dated trip, as the signed-in user (RLS decides
// what is visible). Every fact keeps its row's real scope so privacy can be
// decided later from ids alone (see scopeIndex). Times are given in the
// household's time zone, and days are compared there.
import { readHousehold, readKnown } from '../_shared/remember.ts'
import { APP_TZ } from '../_shared/schedule.ts'
import type { Scope } from './suggestions.ts'

// deno-lint-ignore no-explicit-any
type Db = { from: (table: string) => any }

export type Item = { id: string; title: string; date?: string; scope: Scope }
export type Leg = Item & { location: string | null }
export type TripContext = {
  trip: { id: string; title: string; first: string; last: string; location: string | null; scope: Scope }
  /** The household's IANA time zone: every date and time below is local to it. */
  tz: string
  legs: Leg[]
  sameDays: Item[]
  routines: Item[]
  school: Item[]
  pastLists: { id: string; title: string; items: string[]; scope: Scope }[]
  /** The two memory notes, kept apart: the household's is shared, the person's own is private. */
  known: { household: string; personal: string }
  today: string
}

/** Pseudo-ids the model cites for the two memory notes (see scopeIndex). */
export const MEMORY_HOUSEHOLD = 'memory:household'
export const MEMORY_PERSONAL = 'memory:personal'

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
// "kit" only as a word, so "Kitchen jobs" is not a packing list.
const LIST_TITLE = /pack|leaving|travel|\bkit\b/i
const LIST_QUERY = 'title.ilike.%pack%,title.ilike.%leaving%,title.ilike.%travel%,title.ilike.%kit%'
const SCHOOL_DAYS = 21
/** School messages belong to the household: shared. */
function schoolScope(): Scope {
  return 'compound'
}
const asScope = (v: unknown): Scope => (v === 'couple' || v === 'compound' ? v : 'individual')
const YMD_ONLY = /^\d{4}-\d{2}-\d{2}$/

/** The household's IANA time zone (households.timezone), or the app's when the
 *  row is missing, unreadable or not a zone Intl knows. As symphony-agent's. */
export async function householdTimeZone(db: Db): Promise<string> {
  try {
    const { data, error } = await db.from('households').select('timezone').limit(1)
    const tz = !error && Array.isArray(data) && typeof data[0]?.timezone === 'string' ? data[0].timezone as string : ''
    if (!tz) return APP_TZ
    new Intl.DateTimeFormat('en-CA', { timeZone: tz })
    return tz
  } catch { return APP_TZ }
}

/** The local calendar day of a stored value. A date-only value already is one. */
export function localDay(v: unknown, tz: string): string {
  const s = String(v ?? '')
  if (YMD_ONLY.test(s)) return s
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return s.slice(0, 10)
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/** A stored instant as local wall time with its offset ("2027-02-11T09:00-05:00");
 *  an all-day or date-only value as its local day. */
export function localStamp(v: unknown, tz: string, allDay = false): string {
  const s = String(v ?? '')
  if (allDay || YMD_ONLY.test(s)) return localDay(s, tz)
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return s
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', timeZoneName: 'longOffset',
  }).formatToParts(d).map((p) => [p.type, p.value]))
  const offset = (parts.timeZoneName ?? '').replace(/^GMT/, '') || '+00:00'
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}${offset}`
}
const shift = (ymd: string, n: number): string => {
  const d = new Date(`${ymd}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Weekday keys ('tue') for every day from first to last, at most one week's worth needed. */
function weekdayKeys(first: string, last: string): Set<string> {
  const keys = new Set<string>()
  for (let d = first, i = 0; d <= last && i < 7; d = shift(d, 1), i++) keys.add(DAY_KEYS[new Date(`${d}T12:00:00Z`).getUTCDay()])
  return keys
}

function routineActive(pattern: unknown, keys: Set<string>): boolean {
  const p = (pattern ?? {}) as { type?: string; days?: unknown }
  if (p.type === 'daily') return true
  if (p.type === 'weekly' && Array.isArray(p.days)) return p.days.some((d) => typeof d === 'string' && keys.has(d))
  return false
}

export async function loadTripContext(db: Db, userId: string, taskId: string, today: string): Promise<TripContext | null> {
  const [{ data: t }, tz] = await Promise.all([
    db.from('tasks').select('id, title, scheduled_for, ends_on, location, scope').eq('id', taskId).maybeSingle(),
    householdTimeZone(db),
  ])
  if (!t || !t.scheduled_for) return null
  const first = localDay(t.scheduled_for, tz)
  const last = t.ends_on ? localDay(t.ends_on, tz) : first
  if (last < today) return null

  const [kids, same, routineRows, schoolRows, listRows, household, personal] = await Promise.all([
    db.from('tasks').select('id, title, scheduled_for, is_all_day, location, scope').eq('parent_task_id', taskId).order('scheduled_for', { ascending: true }),
    // A day wider each side covers any zone; the range is checked by local day below.
    db.from('tasks').select('id, title, scheduled_for, is_all_day, scope, parent_task_id').eq('completed', false)
      .gte('scheduled_for', `${shift(first, -1)}T00:00:00Z`).lt('scheduled_for', `${shift(last, 2)}T00:00:00Z`).limit(200),
    db.from('routines').select('id, name, recurrence_pattern, scope, visibility, paused_until').limit(200),
    db.from('school_feed_messages').select('id, source_label, sent_at, sender, text')
      .gte('sent_at', `${shift(today, -SCHOOL_DAYS)}T00:00:00Z`).order('sent_at', { ascending: true }).limit(60),
    // Titles are filtered in the query, so the limit can't cut a packing list off.
    db.from('lists').select('id, title, visibility').or(LIST_QUERY).limit(100),
    readHousehold(db),
    readKnown(db, userId),
  ])

  type Row = { id: string; title: string; scheduled_for: string | null; is_all_day?: boolean | null; location?: string | null; scope?: string; parent_task_id?: string | null }
  const stamp = (r: Row) => localStamp(r.scheduled_for, tz, r.is_all_day === true)
  const legs: Leg[] = ((kids.data ?? []) as Row[])
    .filter((r) => r.scheduled_for)
    .sort((a, b) => String(a.scheduled_for).localeCompare(String(b.scheduled_for)))
    .map((r) => ({ id: r.id, title: r.title, date: stamp(r), scope: asScope(r.scope), location: r.location ?? null }))
  const legIds = new Set(legs.map((l) => l.id))
  const kidIds = new Set(((kids.data ?? []) as Row[]).map((r) => r.id))

  const sameDays: Item[] = ((same.data ?? []) as Row[])
    .filter((r) => r.scheduled_for && r.id !== taskId && !kidIds.has(r.id) && !legIds.has(r.id) && r.parent_task_id !== taskId)
    .filter((r) => localDay(r.scheduled_for, tz) >= first && localDay(r.scheduled_for, tz) <= last)
    .map((r) => ({ id: r.id, title: r.title, date: stamp(r), scope: asScope(r.scope) }))

  const keys = weekdayKeys(first, last)
  const routines: Item[] = ((routineRows.data ?? []) as { id: string; name: string; recurrence_pattern: unknown; scope?: string; visibility?: string; paused_until?: string | null }[])
    .filter((r) => r.visibility !== 'reference' && !(r.paused_until && localDay(r.paused_until, tz) > first) && routineActive(r.recurrence_pattern, keys))
    .map((r) => ({ id: r.id, title: r.name, scope: asScope(r.scope) }))

  // School messages belong to the household: shared.
  const school: Item[] = ((schoolRows.data ?? []) as { id: string; source_label: string; sent_at: string; sender: string; text: string }[])
    .map((m) => ({ id: m.id, title: `${m.source_label}, ${m.sender}: ${m.text.replace(/\s+/g, ' ').slice(0, 300)}`, date: localDay(m.sent_at, tz), scope: schoolScope() }))

  const lists = ((listRows.data ?? []) as { id: string; title: string; visibility?: string }[]).filter((l) => LIST_TITLE.test(l.title))
  const pastLists: TripContext['pastLists'] = []
  if (lists.length) {
    const { data: its } = await db.from('list_items').select('list_id, text').in('list_id', lists.map((l) => l.id)).limit(500)
    for (const l of lists) {
      pastLists.push({
        id: l.id, title: l.title, scope: l.visibility === 'family' ? 'compound' : 'individual',
        items: ((its ?? []) as { list_id: string; text: string }[]).filter((i) => i.list_id === l.id).map((i) => i.text),
      })
    }
  }

  return {
    trip: { id: t.id, title: t.title, first, last, location: t.location ?? null, scope: asScope(t.scope) },
    tz, legs, sameDays, routines, school, pastLists, known: { household, personal }, today,
  }
}

/** Every id in the context mapped to its real scope, for fixing up the model's source scopes. */
export function scopeIndex(ctx: TripContext, before: { key: string; scope: string }[] = []): Map<string, Scope> {
  const m = new Map<string, Scope>()
  m.set(ctx.trip.id, ctx.trip.scope)
  for (const list of [ctx.legs, ctx.sameDays, ctx.routines, ctx.school]) for (const i of list) m.set(i.id, i.scope)
  for (const l of ctx.pastLists) m.set(l.id, l.scope)
  m.set(MEMORY_HOUSEHOLD, 'compound')
  m.set(MEMORY_PERSONAL, 'individual')
  // Earlier suggestions can be cited as `suggestion:<key>`; a private one makes a new item private.
  for (const e of before) m.set(`suggestion:${e.key}`, asScope(e.scope))
  return m
}

/** The tasks a move_task action may target: the trip, its legs and the tasks on its days. */
export function taskTargets(ctx: TripContext): Set<string> {
  return new Set([ctx.trip.id, ...ctx.legs.map((l) => l.id), ...ctx.sameDays.map((i) => i.id)])
}
