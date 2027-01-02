// What Symphony has learned about a day, without asking (Scott, 2027-01-02):
// "seemingly from scratch, but learned over time". Two quiet rules, both read
// from what the family really did, never from what was once planned:
//   · a routine shows while someone still does it, and steps aside when not;
//   · something done on two Saturdays is offered on the third, with a star.
// PURE. Nothing here changes or deletes anything.

import type { Task } from '@/types/task'
import type { Routine } from '@/types/actionable'
import type { TimelineItem } from '@/types/timeline'
import { localYmd } from '@/lib/cadence/config'

/** How many different days each routine was checked off in the last four
 *  weeks. Null while it loads; 'unknown' when it could not be read. */
export type RoutineUse = ReadonlyMap<string, number> | 'unknown' | null
export const USE_DAYS = 28
const ENOUGH = 2
/** A new routine gets this long to prove itself. */
const NEW_DAYS = 14
const DAY = 86_400_000

export function countUse(rows: readonly { entity_id: string; date: string; status: string }[]): Map<string, number> {
  const days = new Map<string, Set<string>>()
  for (const r of rows) {
    if (r.status !== 'completed') continue
    const id = r.entity_id.split('#')[0]
    days.set(id, (days.get(id) ?? new Set()).add(r.date))
  }
  return new Map([...days].map(([id, d]) => [id, d.size]))
}

/** The day's routines with what is really done brought in, whatever its Today
 *  switch says: the kids' bedtime and the dog's breakfast were switched off to
 *  tidy the old list, and are done nearly every day. A list of steps counts
 *  the days its steps were done. Only things with a time: the rest would
 *  only add to what is put away. */
export function doneAnyway(routines: readonly Routine[], use: RoutineUse): { routines: Routine[]; use: RoutineUse } {
  if (!use || use === 'unknown') return { routines: [...routines], use }
  const all = new Map(use)
  for (const r of routines) if (r.parent_routine_id) all.set(r.parent_routine_id, Math.max(all.get(r.parent_routine_id) ?? 0, use.get(r.id) ?? 0))
  const back = (r: Routine) => r.show_on_timeline === false && !r.parent_routine_id && !!r.time_of_day && (all.get(r.id) ?? 0) >= ENOUGH
  const lists = new Set(routines.filter(back).map((r) => r.id))
  return { use: all, routines: routines.map((r) => (back(r) || (r.parent_routine_id && lists.has(r.parent_routine_id) && r.show_on_timeline === false) ? { ...r, show_on_timeline: true } : r)) }
}

export const isRoutineItem = (i: TimelineItem) => i.type === 'routine' || i.type === 'routine-collection'

/** Does this routine still belong in front of them? */
export function inUse(item: TimelineItem, use: RoutineUse, now: Date, keep?: (routineId: string) => boolean): boolean {
  const r = item.originalRoutine
  if (!r || item.completed || r.show_on_day_grid || keep?.(r.id)) return true
  // Not read: show it. Hiding something because of a failed read would be a lie.
  if (use === 'unknown') return true
  if (r.created_at && now.getTime() - new Date(r.created_at).getTime() < NEW_DAYS * DAY) return true
  return (use?.get(r.id) ?? 0) >= ENOUGH
}

export interface Habit {
  key: string
  title: string
  /** 'HH:MM' when they usually do it at a set time. */
  time?: string
  /** "You did this the last 2 Saturdays." */
  why: string
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim()
export const habitKey = (title: string, day: Date) => `${day.getDay()}:${plain(title)}`

/** Things done on this weekday at least twice in the last five weeks, once in
 *  the last two, that aren't on the day or waiting to be done already. */
export function weekdayHabits({ tasks, day, onDay, quiet }: {
  tasks: readonly Task[]
  day: Date
  /** Titles already on the day, routines put away included: those had their chance. */
  onDay: readonly string[]
  /** Keys they asked not to see again. */
  quiet: ReadonlySet<string>
}): Habit[] {
  const today = new Date(day.getFullYear(), day.getMonth(), day.getDate())
  const weeksAgo = (d: Date) => Math.round((today.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / DAY) / 7
  const there = new Set([...onDay, ...tasks.filter((t) => !t.completed).map((t) => t.title)].map(plain))
  const found = new Map<string, Task[]>()
  for (const t of tasks) {
    const when = t.completed ? t.completedAt ?? t.scheduledFor : null
    if (!when || t.parentTaskId || t.isGoal) continue
    const ago = weeksAgo(when), name = plain(t.title)
    if (!Number.isInteger(ago) || ago < 1 || ago > 5 || !name || there.has(name)) continue
    found.set(name, [...(found.get(name) ?? []), t])
  }
  const weekday = day.toLocaleDateString('en-US', { weekday: 'long' })
  return [...found].flatMap(([name, list]) => {
    const on = new Map(list.map((t) => [localYmd((t.completedAt ?? t.scheduledFor)!), t]))
    const latest = Math.min(...list.map((t) => weeksAgo((t.completedAt ?? t.scheduledFor)!)))
    const key = `${day.getDay()}:${name}`
    if (on.size < 2 || latest > 2 || quiet.has(key)) return []
    const timed = [...on.values()].filter((t) => t.scheduledFor && !t.isAllDay).map((t) => t.scheduledFor!.getHours() * 60 + t.scheduledFor!.getMinutes())
    const mid = timed.length === on.size ? Math.round(timed.reduce((a, b) => a + b, 0) / timed.length / 15) * 15 : null
    return [{
      key, title: list.at(-1)!.title, why: `You did this on ${on.size} of the last few ${weekday}s.`,
      ...(mid !== null ? { time: `${String(Math.floor(mid / 60)).padStart(2, '0')}:${String(mid % 60).padStart(2, '0')}` } : {}),
    }]
  })
}
