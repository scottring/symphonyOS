// src/lib/today/routineClash.ts
//
// A routine is what usually happens. When something else on the day is in its
// way, Today says so and offers to skip it once (Scott, 2026-12-16: the 5:15
// pickup on a day the kids are already at skating).

import type { AgendaEntry } from './agenda'
import { displayTitle } from './displayTitle'

export interface RoutineClash { with: string; start: Date; end: Date; /** Not in its way: it is that day's version of the routine. */ same?: true }

/** Minutes left of the other thing below which it is a hand-over, not a clash. */
const SLACK_MS = 5 * 60_000

/**
 * The routines whose start falls inside something with a real start and end,
 * for someone they share. `whoOf` names the people on an item; nobody named
 * means we don't know whose it is, so it never clashes. `alike` says the
 * other thing is the routine itself under that day's name (a family walk on
 * the morning of the weekly family outing): marked, not warned about.
 */
export function routineClashes(entries: readonly AgendaEntry[], whoOf: (item: AgendaEntry['item']) => readonly string[], alike?: (routine: AgendaEntry['item'], other: AgendaEntry['item']) => boolean): Map<string, RoutineClash> {
  const out = new Map<string, RoutineClash>()
  const isRoutine = (e: AgendaEntry) => e.item.type === 'routine' || e.item.type === 'routine-collection'
  const busy = entries
    .filter((e) => !isRoutine(e) && e.hasEnd && !e.item.allDay && !e.item.isFree && !e.item.completed && !e.item.skipped)
    .sort((a, b) => a.start.getTime() - b.start.getTime())
  for (const r of entries) {
    if (!isRoutine(r) || !r.item.originalRoutine || r.item.originalRoutine.background || r.item.completed || r.item.skipped) continue
    const who = whoOf(r.item)
    const at = r.start.getTime()
    const hit = busy.find((b) => b.start.getTime() <= at && b.end.getTime() - at > SLACK_MS && whoOf(b.item).some((id) => who.includes(id)))
    if (hit) out.set(r.item.id, { with: displayTitle(hit.item.title), start: hit.start, end: hit.end, ...(alike?.(r.item, hit.item) ? { same: true as const } : {}) })
  }
  return out
}
