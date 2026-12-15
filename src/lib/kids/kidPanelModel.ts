// The kids' tablets, rebuilt (Scott, 2026-12-10): each kid's tablet is their
// wake-up and go-to-sleep routines, nothing else. No trail, no "next" or
// "later", no timer, no thought catcher. PURE: the clock comes in.
//
// Which routines: the kid's routines with steps (collections in the day
// model). Wake-up is the first one that starts before noon (School morning,
// weekdays only, so a weekend has none). Go-to-sleep is the evening one whose
// name says bed, sleep or night, else the latest one from 5pm on (Kids
// Bedtime routine, not Home from school).
//
// Which shows: wake-up before noon, go-to-sleep from noon, when the kid has
// it today; the screen lets them switch.
//
// A step names who it is for (a parent's "Wake the kids", Kaleb's pull-up);
// a kid sees only their own and the routine's shared steps. The kid's own
// loose routines timed inside a routine (Ella feeds Jax at 7:00 during School
// morning) join its list at their time, so nothing of theirs is out of sight.
//
// A checklist (Scott, 2026-12-10): a kid's untimed routine with steps whose
// name says "checklist" is a third list on their tablet, beside wake-up and
// go-to-sleep. Its things to do during the day come first, then the ones at
// night. A checklist step with the same name as a step in the go-to-sleep
// routine (else in the wake-up one) is the same step: it shows done when
// either is, and ticking it in one list ticks it in the other (the route
// writes both). Same name means the same words, ignoring capitals and
// punctuation. Wake-up and go-to-sleep steps are never paired with each other
// ("Brush teeth" morning and night are two things).
//
// Dry or wet (Scott, 2026-12-11): a step named "Dry or wet?" (or "Wet or
// dry?") is not a tick but a choice. Kaleb marks himself dry or wet when he
// wakes up; either answer checks the step off. The answer itself is kept day
// by day in kid_nights (see kidNights.ts); it comes in as `nightMark`. The
// tablet shows only today's answer: never counts or streaks.

import type { KidRow, MemberDayModel } from '@/lib/wall/kidDayModel'

export type KidRoutineKind = 'wake' | 'sleep' | 'check'

/** A kid's answer on a "Dry or wet?" step. */
export type NightMark = 'dry' | 'wet'

const NIGHT_STEP = /\b(dry\s+or\s+wet|wet\s+or\s+dry)\b/i

/** Is this step a "Dry or wet?" choice? */
export function isNightStep(title: string): boolean {
  return NIGHT_STEP.test(title)
}


/** Where a checklist step sits: things during the day, or at night. */
/** Checklist sections: 'wake' holds the Dry or wet step (asked when the kid
 *  wakes up, about last night), then during the day, then at night. */
export type KidCheckSection = 'wake' | 'day' | 'night'

export interface KidStep {
  /** `${entityType}:${id}`, unique across the day. */
  key: string
  row: KidRow
  /** The full name: "Bag packed: homework folder, take-home folder". */
  title: string
  /** The words a kid reads: "Bag packed". */
  head: string
  /** The rest, for the close-up: "homework folder, take-home folder". */
  detail: string | null
  /** 'HH:MM' when the step has a time of its own (Lights out 8:30). */
  time: string | null
  done: boolean
  /** The same step in another list (a checklist step and its go-to-sleep
   *  twin). Ticking this step ticks these too. */
  twins: KidRow[]
  /** Checklist steps only: when they wake up, during the day or at night. */
  section?: KidCheckSection
  /** A "Dry or wet?" step: today's answer (null: not answered yet). Absent
   *  on every other step. */
  night?: { mark: NightMark | null }
}

export interface KidRoutine {
  kind: KidRoutineKind
  id: string
  title: string
  /** 'HH:MM' it starts; null for a checklist, which has no start. */
  time: string | null
  steps: KidStep[]
  doneCount: number
}

export interface KidRoutines {
  wake: KidRoutine | null
  sleep: KidRoutine | null
  /** The kid's checklist, when they have one today. */
  check: KidRoutine | null
  /** The one the screen opens on, or null when the kid has none today. */
  showing: KidRoutineKind | null
}

const NOON = 12 * 60
const EVENING = 17 * 60
const SLEEPY = /\b(bed|bedtime|sleep|night|nighttime)\b/i
const CHECKLIST = /\bcheck\s?-?lists?\b/i

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : null)

/** The words before the first comma, colon, dash or bracket: "Bag packed". */
export function headTitle(title: string): string {
  return title.split(/\s*[,(—–]\s*|:\s+|\s+-\s+/)[0]?.trim() || title.trim()
}

/** What follows the head: "homework folder, take-home folder". */
export function detailOf(title: string): string | null {
  const head = headTitle(title)
  const rest = title.slice(head.length).replace(/^[\s,:—–(-]+/, '').replace(/\)$/, '').trim()
  return rest || null
}

/** A step that names other people (a parent's "Wake the kids") is theirs. */
function isMine(row: KidRow, memberId: string): boolean {
  return !row.by || row.by.length === 0 || row.by.includes(memberId)
}

/** What the kid marked this morning, from kid_nights (null: not yet). */
export interface KidRoutineOptions { nightMark?: NightMark | null }

function stepFor(row: KidRow, routineTime: string, opts: KidRoutineOptions = {}): KidStep {
  const own = hhmm(row.timeOfDay)
  const night = row.entityType === 'routine' && isNightStep(row.title)
  const mark = night ? opts.nightMark ?? null : null
  return {
    key: `${row.entityType}:${row.id}`,
    row,
    title: row.title,
    head: headTitle(row.title),
    detail: detailOf(row.title),
    // The routine's own start time on every step says nothing; a step's own time does.
    time: own && own !== routineTime ? own : null,
    // A "Dry or wet?" step is done once it is answered.
    done: row.done || mark != null,
    twins: [],
    ...(night ? { night: { mark } } : {}),
  }
}

/** The words of a step's name, for "same step": no capitals, no punctuation. */
export function sameStepName(title: string): string {
  return title.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}

export function buildKidRoutines(model: MemberDayModel, memberId: string, now: Date, opts: KidRoutineOptions = {}): KidRoutines {
  const timed = model.collections
    .filter((c) => c.timeOfDay != null)
    .map((c) => {
      const time = hhmm(c.timeOfDay)!
      return { c, time, start: toMin(time), steps: c.rows.filter((r) => isMine(r, memberId)).map((r) => stepFor(r, time, opts)) }
    })
    .filter((x) => x.steps.length > 0)
    .sort((a, b) => a.start - b.start)

  const wakeSrc = timed.find((x) => x.start < NOON) ?? null
  const evening = timed.filter((x) => x.start >= EVENING)
  const sleepSrc = evening.find((x) => SLEEPY.test(x.c.title)) ?? evening[evening.length - 1] ?? null

  const routine = (kind: KidRoutineKind, src: typeof wakeSrc): KidRoutine | null => {
    if (!src) return null
    const steps = withLoose(src.steps, model, memberId, src.start, kind, opts)
    return { kind, id: src.c.id, title: src.c.title, time: src.time, steps, doneCount: steps.filter((s) => s.done).length }
  }
  const wake = routine('wake', wakeSrc)
  const sleep = routine('sleep', sleepSrc)
  const check = checklist(model, memberId, wake, sleep, opts)

  const nowMin = now.getHours() * 60 + now.getMinutes()
  const prefer: KidRoutineKind = nowMin < NOON ? 'wake' : 'sleep'
  const showing = (prefer === 'wake' ? wake ?? sleep : sleep ?? wake)?.kind ?? check?.kind ?? null
  return { wake, sleep, check, showing }
}

/** The kid's checklist: their first untimed routine named a checklist, its
 *  steps paired with the same steps in go-to-sleep (else wake-up), which then
 *  read done when either is. Pairs `wake` and `sleep` in place. */
function checklist(model: MemberDayModel, memberId: string, wake: KidRoutine | null, sleep: KidRoutine | null, opts: KidRoutineOptions): KidRoutine | null {
  const src = model.collections.find((c) => c.timeOfDay == null && CHECKLIST.test(c.title) && c.rows.some((r) => isMine(r, memberId)))
  if (!src) return null
  const steps = src.rows.filter((r) => isMine(r, memberId)).map((r) => stepFor(r, '', opts))
  const taken = new Set<KidStep>()
  const twinIn = (routine: KidRoutine | null, name: string) =>
    routine?.steps.find((s) => !taken.has(s) && sameStepName(s.title) === name) ?? null
  for (const step of steps) {
    const name = sameStepName(step.title)
    const inSleep = twinIn(sleep, name)
    const twin = inSleep ?? twinIn(wake, name)
    if (twin) {
      taken.add(twin)
      step.twins.push(twin.row)
      twin.twins.push(step.row)
      const done = step.done || twin.done
      step.done = done
      twin.done = done
    }
    step.section = step.night ? 'wake' : inSleep || (step.time && toMin(step.time) >= EVENING) ? 'night' : 'day'
  }
  // Recount the two routines: a step may now read done through its twin.
  for (const r of [wake, sleep]) if (r) r.doneCount = r.steps.filter((s) => s.done).length
  // When they wake up first, then during the day, then at night, each in the
  // checklist's own order.
  const ordered = (['wake', 'day', 'night'] as const).flatMap((sec) => steps.filter((s) => s.section === sec))
  return { kind: 'check', id: src.id, title: src.title, time: null, steps: ordered, doneCount: ordered.filter((s) => s.done).length }
}

/** The kid's own loose routines timed inside the routine (from its start to
 *  its last timed step): one at its start comes first, a later one after the
 *  steps at or before its time. */
function withLoose(steps: KidStep[], model: MemberDayModel, memberId: string, start: number, kind: KidRoutineKind, opts: KidRoutineOptions): KidStep[] {
  const end = Math.max(start, ...steps.map((s) => (s.time ? toMin(s.time) : start)))
  const inSteps = new Set(steps.map((s) => s.key))
  const loose = [...(model.reading ? [model.reading] : []), ...Object.values(model.bands).flat()]
    .filter((r) => r.timeOfDay != null && isMine(r, memberId))
    .map((r) => ({ ...stepFor(r, '', opts), time: hhmm(r.timeOfDay) }))
    .filter((s) => !inSteps.has(s.key) && toMin(s.time!) >= start && toMin(s.time!) <= end)
    .filter((s) => (kind === 'wake' ? toMin(s.time!) < NOON : toMin(s.time!) >= EVENING))
    .sort((a, b) => toMin(a.time!) - toMin(b.time!))
  const out = [...steps]
  let first = 0
  for (const e of loose) {
    const t = toMin(e.time!)
    // At the routine's own start: before its steps, in order.
    if (t === start) { out.splice(first++, 0, e); continue }
    // An untimed step keeps the time of the step before it ("Into bed" after
    // an 8:15 read is not a 7:30 step).
    let at = 0, running = start
    for (let i = 0; i < out.length; i++) {
      if (out[i].time) running = toMin(out[i].time!)
      if (running > t) break
      at = i + 1
    }
    out.splice(at, 0, e)
  }
  return out
}

/** "8:30" from "20:30": am/pm is obvious on a kid's routine. */
export function clockLabel(time: string | null): string | null {
  if (!time) return null
  const h = Number(time.slice(0, 2))
  return `${h % 12 === 0 ? 12 : h % 12}:${time.slice(3, 5)}`
}
