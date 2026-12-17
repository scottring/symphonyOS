import { describe, it, expect } from 'vitest'
import {
  monthStartOf, belongsToMonth, isPlacedOnMonth, belongsToSeason, isPlacedOnSeason, isPlacement,
} from './periodPlacement'
import type { Seasons } from '@/lib/cadence/seasons'

const d = (y: number, m: number, day: number) => new Date(y, m, day)

describe('monthStartOf', () => {
  it('is the first of the month at midnight', () => {
    const s = monthStartOf(new Date(2026, 8, 17, 15, 45))
    expect([s.getFullYear(), s.getMonth(), s.getDate(), s.getHours()]).toEqual([2026, 8, 1, 0])
  })
})

// The two predicates differ ONLY on the NULL row, and mixing them up is the bug
// (the same lesson as weekPlacement.ts).
describe('belongsToMonth vs isPlacedOnMonth', () => {
  const sep = d(2026, 8, 1)
  const oct = d(2026, 9, 1)

  it('an explicitly stamped row belongs to and is placed on its month only', () => {
    const task = { monthStart: sep }
    expect(belongsToMonth(task, sep)).toBe(true)
    expect(isPlacedOnMonth(task, sep)).toBe(true)
    expect(belongsToMonth(task, oct)).toBe(false)
    expect(isPlacedOnMonth(task, oct)).toBe(false)
  })

  // A legacy row (no month_start) used to mean "the current month". The POOL
  // keeps showing it — scoping it away would make an existing month plan
  // vanish. A one-row-per-month surface must NOT count it, or it repeats in
  // every month of the navigator.
  it('a NULL row belongs to any month but is placed on none', () => {
    const legacy = { monthStart: undefined }
    expect(belongsToMonth(legacy, sep)).toBe(true)
    expect(belongsToMonth(legacy, oct)).toBe(true)
    expect(isPlacedOnMonth(legacy, sep)).toBe(false)
  })

  it('compares by calendar day, not by millisecond', () => {
    expect(belongsToMonth({ monthStart: new Date(2026, 8, 1, 9) }, sep)).toBe(true)
  })
})

describe('belongsToSeason vs isPlacedOnSeason', () => {
  const fall = d(2026, 9, 1)
  const summer = d(2026, 6, 1)
  it('mirror the month predicates exactly', () => {
    expect(belongsToSeason({ seasonStart: fall }, fall)).toBe(true)
    expect(belongsToSeason({ seasonStart: fall }, summer)).toBe(false)
    expect(isPlacedOnSeason({ seasonStart: fall }, fall)).toBe(true)
    expect(belongsToSeason({ seasonStart: undefined }, summer)).toBe(true)
    expect(isPlacedOnSeason({ seasonStart: undefined }, summer)).toBe(false)
  })
})

// A season's boundary is a household setting, not a calendar fact — moving
// it must not strand rows stamped under the old one (demo run 2026-09-06:
// Fall moved Oct 1 → Sep 1 and every row stamped Oct 1 fell off the season
// list). Membership is a RANGE test against the CURRENT seasons, not an
// exact-day match.
describe('belongsToSeason / isPlacedOnSeason under a moved boundary', () => {
  const seasons: Seasons = [
    { name: 'Spring', month: 3, day: 1 },
    { name: 'Summer', month: 6, day: 1 },
    { name: 'Fall', month: 9, day: 1 }, // moved here from Oct 1
    { name: 'Winter', month: 12, day: 1 },
  ]
  const fallStart = d(2026, 8, 1) // Sep 1 2026 — the new Fall boundary

  it('a row stamped under the OLD Oct 1 boundary still belongs to, and is placed on, the Fall that now starts Sep 1', () => {
    const strandedRow = { seasonStart: d(2026, 9, 1) } // Oct 1 2026 — the old stamp
    expect(belongsToSeason(strandedRow, fallStart, seasons)).toBe(true)
    expect(isPlacedOnSeason(strandedRow, fallStart, seasons)).toBe(true)
  })

  it('a row stamped Dec 1 (the next season) does not belong to Fall', () => {
    const winterRow = { seasonStart: d(2026, 11, 1) } // Dec 1 2026
    expect(belongsToSeason(winterRow, fallStart, seasons)).toBe(false)
    expect(isPlacedOnSeason(winterRow, fallStart, seasons)).toBe(false)
  })

  it('NULL-row semantics are unchanged by the range test', () => {
    const legacy = { seasonStart: undefined }
    expect(belongsToSeason(legacy, fallStart, seasons)).toBe(true)
    expect(isPlacedOnSeason(legacy, fallStart, seasons)).toBe(false)
  })
})

describe('isPlacement', () => {
  it('is true for any write that moves the task in time', () => {
    expect(isPlacement({ bucket: 'week' })).toBe(true)
    expect(isPlacement({ scheduledFor: new Date() })).toBe(true)
    expect(isPlacement({ weekStart: new Date() })).toBe(true)
    expect(isPlacement({ monthStart: new Date() })).toBe(true)
    expect(isPlacement({ seasonStart: new Date() })).toBe(true)
  })
  it('is false for edits that leave it where it is', () => {
    expect(isPlacement({ title: 'x' })).toBe(false)
    expect(isPlacement({ completed: true })).toBe(false)
    expect(isPlacement({ notes: 'y', context: 'family' })).toBe(false)
    expect(isPlacement({})).toBe(false)
  })
})
