// The one Later list: everything open with no day in the next week and not
// on this week's list. What used to sit on Month, Season and Someday is all
// here. The same sections as the app's TownLater.

import { townWhen } from './townNotes'
import { isLetGo } from '@/lib/planning/letGo'
import { localYmd } from '@/lib/cadence/config'
import type { Task } from '@/types/task'

/** `fresh`: nobody has said when yet (just written down, or left over from an
 *  old month, season or week). `rest`: put in Later on purpose. */
export interface LaterSections { fresh: Task[]; dated: Task[]; rest: Task[] }

export function laterSections(tasks: Task[], now: Date, search = ''): LaterSections {
  const needle = search.trim().toLowerCase()
  const out: LaterSections = { fresh: [], dated: [], rest: [] }
  for (const t of tasks) {
    if (t.completed || t.parentTaskId || t.category === 'paper' || isLetGo(t)) continue
    if (needle && !t.title.toLowerCase().includes(needle)) continue
    const when = townWhen({ scheduledFor: t.scheduledFor, bucket: t.bucket, weekStart: t.weekStart ? localYmd(t.weekStart) : null, endsOn: t.endsOn }, now)
    if (when === 'later') out.dated.push(t)
    else if (when === 'none') (t.bucket === 'someday' ? out.rest : out.fresh).push(t)
  }
  const newest = (a: Task, b: Task) => b.createdAt.getTime() - a.createdAt.getTime()
  out.fresh.sort(newest)
  out.rest.sort(newest)
  out.dated.sort((a, b) => a.scheduledFor!.getTime() - b.scheduledFor!.getTime())
  return out
}
