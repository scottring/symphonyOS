// The kids' jobs on the kitchen wall (spec 2026-12-02-wall-jobs-and-school):
// guidance, not tracking. A job is a kid's routine whose name has a picture
// (feed Jax, make your bed, plate to the sink …); the wall shows each kid's
// jobs today as cartoon cards, the weekly ones under their day, and lets the
// job whose time has come lead Home for a while. Nothing here is ticked.
//
// PURE: no React, no Supabase, no clock reads — `date` and `now` come in.

import type { Routine } from '@/types/actionable'
import type { FamilyMember } from '@/types/family'
import { matchesRecurrenceForDate, resolveRoutineOnWall } from '@/lib/routineUtils'
import { groupRoutineSteps } from '@/lib/today/routineCollections'
import { stepAppliesOnDate } from '@/lib/today/stepSchedule'

export type JobPicture = 'jax' | 'bookbag' | 'backpack' | 'table' | 'plate' | 'clothes' | 'bedtime' | 'bed' | 'broom'

export interface WallJob {
  id: string
  /** The collection a step belongs to; null for a routine on its own. */
  parentId: string | null
  title: string
  picture: JobPicture
  /** The kids it's for (never a parent). */
  kidIds: string[]
  /** 'HH:MM', or null for a job with no time. */
  time: string | null
  /** What the card says for when: '7:00', or a part of the day. */
  when: string
  /** Minutes after midnight, or null. */
  minutes: number | null
}

export interface WallJobsModel {
  kids: { member: FamilyMember; jobs: WallJob[] }[]
  /** The weekly jobs not on today, under the day they come (two days at most). */
  week: { day: string; picture: JobPicture; titles: string[] }[]
}

// Checked in order: the more particular picture first ("clean out book bags"
// is the book bag, not the broom; "make bed and straighten room" the bed).
const PICTURES: [JobPicture, RegExp][] = [
  ['jax', /\bjaxx?\b/i],
  ['bookbag', /book ?bags?|bookbag|clean out .*bag/i],
  ['backpack', /backpack|bag packed|by the door/i],
  ['table', /\bset (the )?table/i],
  ['plate', /\bplates?\b|dish|\bclear\b/i],
  ['clothes', /clothes|laundry|hamper|\bsheets\b/i],
  ['bedtime', /bedtime/i],
  ['bed', /\bbeds?\b/i],
  ['broom', /tidy|clean|sweep|straighten/i],
]

/** The job's picture, or null: a routine without one is not a job. */
export function jobPicture(name: string): JobPicture | null {
  for (const [picture, re] of PICTURES) if (re.test(name)) return picture
  return null
}

const PART_OF_DAY: Partial<Record<JobPicture, string>> = {
  bed: 'Before school', table: 'Before dinner', plate: 'After dinner', backpack: 'Before bed', clothes: 'Before bed', bedtime: 'Before bed',
}
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const offWall = (r: Routine) => r.show_on_kiosk === false || !!r.background

function job(r: Routine, parent: Routine | null, kidIds: string[], picture: JobPicture): WallJob {
  const raw = r.time_of_day ?? parent?.time_of_day ?? null
  const time = raw ? raw.slice(0, 5) : null
  const minutes = time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : null
  const when = minutes != null ? `${Math.floor(minutes / 60) % 12 || 12}:${String(minutes % 60).padStart(2, '0')}` : PART_OF_DAY[picture] ?? 'Anytime'
  return { id: r.id, parentId: parent?.id ?? null, title: r.name, picture, kidIds, time, when, minutes }
}

/** Every job due on `date`, once each, with the kids it's for. */
function jobsOn(routines: Routine[], kidIds: ReadonlySet<string>, date: Date): WallJob[] {
  const out: WallJob[] = []
  // Whether a routine is on the wall today is the wall's one rule
  // (resolveRoutineOnWall): off the wall, in the background, resting, not
  // due today or outside the Family layer — hidden.
  const take = (r: Routine, parent: Routine | null) => {
    const picture = jobPicture(r.name)
    if (!picture) return
    const on = resolveRoutineOnWall(r, date)
    if (!on.shows) return
    const kidsFor = on.owners.filter((id) => kidIds.has(id))
    if (kidsFor.length) out.push(job(r, parent, kidsFor, picture))
  }
  const { collections, standalone } = groupRoutineSteps(routines)
  for (const r of standalone) take(r, null)
  // A collection's parent may be resting and unassigned on purpose: its steps
  // carry who does them. The parent, off the wall, takes its steps with it;
  // its days and time are the steps' too.
  for (const c of collections) {
    if (offWall(c) || !matchesRecurrenceForDate(c, date, null)) continue
    for (const s of c.steps) if (stepAppliesOnDate(s, date)) take(s, c)
  }
  return out.sort((a, b) => (a.minutes ?? 1e4) - (b.minutes ?? 1e4) || a.title.localeCompare(b.title))
}

/** How long a timed job stays on the board after its time: as long as it
 *  may lead Home (dueJobs). */
const GONE_BY_MINUTES = 30

/** With `now`, a timed job whose time has gone by (half an hour after it)
 *  leaves the board; a job with no time stays all day. Without it, the day's
 *  every job. */
export function wallJobs(input: { routines: Routine[]; kids: FamilyMember[]; date: Date; now?: Date }): WallJobsModel {
  const { routines, kids, date, now } = input
  const kidIds = new Set(kids.map((k) => k.id))
  const today = jobsOn(routines, kidIds, date)
  const todayIds = new Set(today.map((j) => j.id))
  const seen = new Set<string>()
  const week: WallJobsModel['week'] = []
  for (let i = 1; i <= 6 && week.length < 2; i++) {
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate() + i, 12)
    const jobs = jobsOn(routines, kidIds, day).filter((j) => !todayIds.has(j.id) && !seen.has(j.id))
    if (!jobs.length) continue
    jobs.forEach((j) => seen.add(j.id))
    week.push({ day: DAY_NAMES[day.getDay()], picture: jobs[0].picture, titles: jobs.map((j) => j.title) })
  }
  const nowMinutes = now ? now.getHours() * 60 + now.getMinutes() : null
  const onBoard = today.filter((j) => nowMinutes == null || j.minutes == null || nowMinutes < j.minutes + GONE_BY_MINUTES)
  return {
    kids: kids.map((member) => ({ member, jobs: onBoard.filter((j) => j.kidIds.includes(member.id)) })),
    week,
  }
}

/** The jobs whose time has come: from their time for half an hour, or until
 *  the next timed thing on the day starts, whichever is sooner. Earliest first. */
export function dueJobs(jobs: WallJob[], now: Date, laterStarts: number[]): WallJob[] {
  const nowMs = now.getTime()
  return jobs
    .filter((j) => {
      if (j.minutes == null) return false
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, j.minutes).getTime()
      const next = laterStarts.filter((t) => t > start).sort((a, b) => a - b)[0] ?? Infinity
      return start <= nowMs && nowMs < Math.min(start + 30 * 60_000, next)
    })
    .sort((a, b) => a.minutes! - b.minutes! || a.title.localeCompare(b.title))
}
