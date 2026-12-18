// What the town has to show: open things with a place, when each one matters,
// and which rooms have their light on. The same rules as the app's
// TownNotes.swift and the map on the Mac.

import { currentTown, whereIs } from './places'
import { localYmd, parseLocalYmd, readCadenceConfig, weekOf, type WeekStart } from '@/lib/cadence/config'
import { covers, lastDayOf } from '@/lib/tasks/dateRange'

export type TownWhen = 'today' | 'week' | 'later' | 'none'
const ORDER: TownWhen[] = ['today', 'week', 'later', 'none']

export interface TownTask {
  id: string
  title: string
  place: string | null
  scheduledFor?: Date | null
  bucket?: string | null
  /** "2026-12-12", the first day of the week it was put on. */
  weekStart?: string | null
  /** A day it's due by, for a task with no day of its own. */
  dueOn?: Date | null
  /** The last day of one that runs over several days. */
  endsOn?: Date | null
  assignedTo?: string | null
  assignedToAll?: string[] | null
  createdAt?: Date | null
}

export interface TownNote extends TownTask { when: TownWhen; late: boolean; owners: string[] }

const dayOf = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000

/** Today: due or planned by now. A slip of more than a week waits under This
 *  week, so old ones don't keep every light on. */
export function townWhen(t: Pick<TownTask, 'scheduledFor' | 'bucket' | 'weekStart' | 'endsOn'>, now: Date, startsOn: WeekStart = readCadenceConfig().weekStartsOn): TownWhen {
  if (t.scheduledFor) {
    if (covers(t, now)) return 'today'
    // Past: counted from its last day (a range still under way is today's, above).
    const from = dayOf(t.scheduledFor) > dayOf(now) ? t.scheduledFor : (lastDayOf(t) ?? t.scheduledFor)
    const days = dayOf(from) - dayOf(now)
    if (days <= 0) return days >= -7 ? 'today' : 'week'
    return days <= 7 ? 'week' : 'later'
  }
  if (t.bucket !== 'week') return 'none'
  // An old row on the week's list with no week of its own is this week's, as
  // the Week page reads it.
  if (!t.weekStart) return 'week'
  const first = (d: Date) => localYmd(weekOf(d, startsOn))
  return first(parseLocalYmd(t.weekStart)) === first(now) ? 'week' : 'none'
}

export function townNotes(tasks: TownTask[], now: Date): TownNote[] {
  return tasks
    .filter((t) => whereIs(t.place))
    .map((t) => ({
      ...t, when: townWhen(t, now), late: !!t.scheduledFor && dayOf(lastDayOf(t) ?? t.scheduledFor) < dayOf(now),
      owners: t.assignedToAll?.length ? t.assignedToAll : t.assignedTo ? [t.assignedTo] : [],
    }))
    .sort((a, b) =>
      ORDER.indexOf(a.when) - ORDER.indexOf(b.when)
      || Number(a.late) - Number(b.late)
      || (a.scheduledFor?.getTime() ?? Infinity) - (b.scheduledFor?.getTime() ?? Infinity) || 0
      || (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0))
}

/** The ones that light a room: today's and this week's. */
export const isHot = (n: TownNote) => n.when === 'today' || n.when === 'week'
export const inBuilding = (notes: TownNote[], building: string) => notes.filter((n) => whereIs(n.place)?.building.id === building)

/** The places with something this week, home's rooms by name and the rest by
 *  building: "Bathroom, Kitchen, Shops and restaurants". */
export function hotPlaces(notes: TownNote[]): string[] {
  const names = notes.filter(isHot).map((n) => { const w = whereIs(n.place)!; return w.building.id === 'home' ? w.room.name : w.building.name })
  return [...new Set(names)]
}

/** What the kitchen wall may show: anyone walks past it, the kids and guests
 *  included. A building the family keeps off the wall (health, money and work
 *  until they say otherwise) never does, though it stands in the town; away
 *  from home, only what is for today or this week. Presents never do: the
 *  person one is for may be standing there. */
export function onKitchenWall(n: TownNote): boolean {
  const building = whereIs(n.place)?.building.id
  if (!building || n.place === 'gifts' || currentTown().offWall.has(building)) return false
  return building === 'home' || isHot(n)
}
