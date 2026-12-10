import { describe, it, expect } from 'vitest'
import type { Routine, RecurrencePattern } from '@/types/actionable'
import { matchesRecurrenceForDate, withinSeries, getRoutinesForDatePure, isEverydayRoutine, weekdayKeyForDate, scheduleRoutineOnDate, effectiveTimeOfDay } from './routineUtils'

function makeRoutine(pattern: RecurrencePattern, overrides: Partial<Routine> = {}): Routine {
  return {
    id: 'r1',
    user_id: 'u1',
    name: 'Test',
    description: null,
    default_assignee: null,
    assigned_to: null,
    assigned_to_all: null,
    visibility: 'active',
    paused_until: null,
    recurrence_pattern: pattern,
    time_of_day: null,
    raw_input: null,
    show_on_timeline: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

describe('matchesRecurrenceForDate — since_last', () => {
  const today = new Date(2026, 4, 17) // 2026-05-17 local

  it('surfaces immediately when never completed', () => {
    const routine = makeRoutine({ type: 'since_last', interval: 6, unit: 'weeks' })
    expect(matchesRecurrenceForDate(routine, today, null)).toBe(true)
  })

  it('hides while still within the interval (weeks)', () => {
    const routine = makeRoutine({ type: 'since_last', interval: 6, unit: 'weeks' })
    const lastCompleted = new Date(2026, 4, 10) // 7 days ago
    expect(matchesRecurrenceForDate(routine, today, lastCompleted)).toBe(false)
  })

  it('surfaces once the interval has elapsed (weeks)', () => {
    const routine = makeRoutine({ type: 'since_last', interval: 6, unit: 'weeks' })
    const lastCompleted = new Date(2026, 2, 1) // ~11 weeks ago
    expect(matchesRecurrenceForDate(routine, today, lastCompleted)).toBe(true)
  })

  it('surfaces exactly on the due date boundary', () => {
    const routine = makeRoutine({ type: 'since_last', interval: 7, unit: 'days' })
    const lastCompleted = new Date(2026, 4, 10) // exactly 7 days ago
    expect(matchesRecurrenceForDate(routine, today, lastCompleted)).toBe(true)
  })

  it('keeps surfacing every day after the due date (until completed)', () => {
    const routine = makeRoutine({ type: 'since_last', interval: 6, unit: 'weeks' })
    const lastCompleted = new Date(2025, 11, 1) // way over 6 weeks
    // matches today
    expect(matchesRecurrenceForDate(routine, today, lastCompleted)).toBe(true)
    // and tomorrow
    const tomorrow = new Date(2026, 4, 18)
    expect(matchesRecurrenceForDate(routine, tomorrow, lastCompleted)).toBe(true)
  })

  it('handles months unit via calendar math (not naive 30-day)', () => {
    const routine = makeRoutine({ type: 'since_last', interval: 6, unit: 'months' })
    // Completed on 2025-11-17, due date = 2026-05-17 (calendar +6 months)
    const lastCompleted = new Date(2025, 10, 17)
    expect(matchesRecurrenceForDate(routine, today, lastCompleted)).toBe(true)
    // One day before the calendar boundary → still hidden
    const dayBefore = new Date(2026, 4, 16)
    expect(matchesRecurrenceForDate(routine, dayBefore, lastCompleted)).toBe(false)
  })

  it('defaults to interval=1, unit=weeks when fields missing', () => {
    const routine = makeRoutine({ type: 'since_last' })
    const lastCompleted = new Date(2026, 4, 9) // 8 days ago
    expect(matchesRecurrenceForDate(routine, today, lastCompleted)).toBe(true)
    const lastWeek = new Date(2026, 4, 13) // 4 days ago → still hidden
    expect(matchesRecurrenceForDate(routine, today, lastWeek)).toBe(false)
  })
})

describe('getRoutinesForDatePure with since_last', () => {
  it('uses the completion map per routine', () => {
    const haircut = makeRoutine({ type: 'since_last', interval: 6, unit: 'weeks' }, { id: 'haircut' })
    const plants = makeRoutine({ type: 'since_last', interval: 1, unit: 'weeks' }, { id: 'plants' })
    const daily = makeRoutine({ type: 'daily' }, { id: 'brush' })
    const today = new Date(2026, 4, 17)

    const completions = new Map<string, Date>([
      ['haircut', new Date(2026, 4, 10)], // 1 week ago — still hidden
      ['plants', new Date(2026, 4, 8)], // 9 days ago — surfaces
    ])

    const result = getRoutinesForDatePure([haircut, plants, daily], today, completions)
    const ids = result.map(r => r.id).sort()
    expect(ids).toEqual(['brush', 'plants'])
  })

  it('falls back to "always due" when no completion map supplied', () => {
    const haircut = makeRoutine({ type: 'since_last', interval: 6, unit: 'weeks' }, { id: 'haircut' })
    const today = new Date(2026, 4, 17)
    const result = getRoutinesForDatePure([haircut], today)
    expect(result.map(r => r.id)).toEqual(['haircut'])
  })
})

describe('isEverydayRoutine', () => {
  it('treats a plain daily routine as everyday', () => {
    expect(isEverydayRoutine({ type: 'daily' })).toBe(true)
  })

  it('treats a weekly routine covering all five weekdays as everyday', () => {
    expect(isEverydayRoutine({ type: 'weekly', days: ['mon', 'tue', 'wed', 'thu', 'fri'] })).toBe(true)
  })

  it('treats a weekly routine covering all seven days as everyday', () => {
    expect(
      isEverydayRoutine({ type: 'weekly', days: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] }),
    ).toBe(true)
  })

  it('is case-insensitive on day strings', () => {
    expect(isEverydayRoutine({ type: 'weekly', days: ['MON', 'Tue', 'wed', 'THU', 'Fri'] })).toBe(true)
  })

  it('does NOT treat an occasional weekly routine (e.g. soccer Tue/Thu) as everyday', () => {
    expect(isEverydayRoutine({ type: 'weekly', days: ['tue', 'thu'] })).toBe(false)
  })

  it('does NOT treat a weekday-missing weekly routine as everyday', () => {
    // Mon–Thu only — missing Fri, so not "every weekday"
    expect(isEverydayRoutine({ type: 'weekly', days: ['mon', 'tue', 'wed', 'thu'] })).toBe(false)
  })

  it('returns false for monthly / specific_days / since_last patterns', () => {
    expect(isEverydayRoutine({ type: 'monthly', day_of_month: 1 })).toBe(false)
    expect(isEverydayRoutine({ type: 'specific_days', dates: ['2026-07-04'] })).toBe(false)
    expect(isEverydayRoutine({ type: 'since_last', interval: 6, unit: 'weeks' })).toBe(false)
  })

  it('returns false for missing / undefined pattern', () => {
    expect(isEverydayRoutine(undefined)).toBe(false)
    expect(isEverydayRoutine(null)).toBe(false)
  })

  it('returns false for a weekly routine with no days array', () => {
    expect(isEverydayRoutine({ type: 'weekly' })).toBe(false)
  })
})

describe('weekdayKeyForDate', () => {
  it('maps each weekday to its recurrence key', () => {
    // 2026-05-17 is a Sunday
    expect(weekdayKeyForDate(new Date(2026, 4, 17))).toBe('sun')
    expect(weekdayKeyForDate(new Date(2026, 4, 18))).toBe('mon')
    expect(weekdayKeyForDate(new Date(2026, 4, 23))).toBe('sat')
  })
})

describe('scheduleRoutineOnDate', () => {
  it('converts the routine to weekly on the dropped weekday at the given time', () => {
    const routine = makeRoutine({ type: 'weekly', days: [] })
    const sat = new Date(2026, 4, 23) // Saturday
    expect(scheduleRoutineOnDate(routine, sat, '10:00')).toEqual({
      recurrence_pattern: { type: 'weekly', days: ['sat'] },
      time_of_day: '10:00',
    })
  })

  it('preserves other recurrence fields while overriding type/days', () => {
    const routine = makeRoutine({ type: 'monthly', day_of_month: 5, interval: 2 })
    const wed = new Date(2026, 4, 20) // Wednesday
    expect(scheduleRoutineOnDate(routine, wed, '14:30')).toEqual({
      recurrence_pattern: { type: 'weekly', days: ['wed'], day_of_month: 5, interval: 2 },
      time_of_day: '14:30',
    })
  })
})

describe('effectiveTimeOfDay — a Step happens when its collection happens', () => {
  it('inherits the parent collection time when the step has none', () => {
    // The real shape that broke the wall: "Camp Mornings" carries 07:00 and is
    // visibility:'reference'; its five Steps are active with time_of_day null.
    const parent = makeRoutine({ type: 'daily' }, { id: 'p', name: 'Camp Mornings', time_of_day: '07:00:00' })
    const step = makeRoutine({ type: 'daily' }, { id: 's', name: 'Eat breakfast', time_of_day: null, parent_routine_id: 'p' })
    expect(effectiveTimeOfDay(step, new Map([['p', parent]]))).toBe('07:00:00')
  })

  it('keeps a step its own time when it has one', () => {
    const parent = makeRoutine({ type: 'daily' }, { id: 'p', time_of_day: '07:00:00' })
    const step = makeRoutine({ type: 'daily' }, { id: 's', time_of_day: '06:03:00', parent_routine_id: 'p' })
    expect(effectiveTimeOfDay(step, new Map([['p', parent]]))).toBe('06:03:00')
  })

  it('stays null when neither the step nor its collection has a time', () => {
    const parent = makeRoutine({ type: 'daily' }, { id: 'p', name: 'School AM Routine', time_of_day: null })
    const step = makeRoutine({ type: 'daily' }, { id: 's', time_of_day: null, parent_routine_id: 'p' })
    expect(effectiveTimeOfDay(step, new Map([['p', parent]]))).toBeNull()
  })

  it('stays null for a parentless routine, and when the parent is not loaded', () => {
    const orphan = makeRoutine({ type: 'daily' }, { id: 's', time_of_day: null, parent_routine_id: 'missing' })
    expect(effectiveTimeOfDay(makeRoutine({ type: 'daily' }, { time_of_day: null }), new Map())).toBeNull()
    expect(effectiveTimeOfDay(orphan, new Map())).toBeNull()
  })

  it('does not loop forever on a routine that is its own parent', () => {
    const self = makeRoutine({ type: 'daily' }, { id: 'x', time_of_day: null, parent_routine_id: 'x' })
    expect(effectiveTimeOfDay(self, new Map([['x', self]]))).toBeNull()
  })
})

// A weekend routine is ONE commitment with a window, not one per day:
// "routines that need to happen on the weekend either day, rather than always
// being shown on Saturday or Sunday" (Scott, 2026-09-20).
describe('matchesRecurrenceForDate — weekend', () => {
  const routine = makeRoutine({ type: 'weekend' })
  const sat = new Date(2026, 8, 19)
  const sun = new Date(2026, 8, 20)
  const wed = new Date(2026, 8, 16)

  it('offers itself on both days of the weekend', () => {
    expect(matchesRecurrenceForDate(routine, sat, null)).toBe(true)
    expect(matchesRecurrenceForDate(routine, sun, null)).toBe(true)
  })

  it('stays away on a weekday', () => {
    expect(matchesRecurrenceForDate(routine, wed, null)).toBe(false)
  })

  it('is settled for the window once it is done — Saturday does not ask again on Sunday', () => {
    expect(matchesRecurrenceForDate(routine, sun, sat)).toBe(false)
    // …but the day it was done still shows it, so it can be seen and undone.
    expect(matchesRecurrenceForDate(routine, sat, sat)).toBe(true)
  })

  it('comes back the following weekend', () => {
    const nextSat = new Date(2026, 8, 26)
    expect(matchesRecurrenceForDate(routine, nextSat, sat)).toBe(true)
  })

  // Labor Day, Mon Sep 7 2026: the window is Sat 5 – Mon 7.
  it('covers a long weekend, and is settled across the whole of it', () => {
    const laborSat = new Date(2026, 8, 5)
    const laborMon = new Date(2026, 8, 7)
    expect(matchesRecurrenceForDate(routine, laborMon, null)).toBe(true)
    expect(matchesRecurrenceForDate(routine, laborMon, laborSat)).toBe(false)
  })
})

// Scott's "Weed the backyard" (2026-10-03): every OTHER weekend, done once.
describe('matchesRecurrenceForDate — weekend, every other weekend', () => {
  const routine = { recurrence_pattern: { type: 'weekend', interval: 2, start_date: '2026-09-05' } } as never
  it('offers it on both days of an on-weekend', () => {
    expect(matchesRecurrenceForDate(routine, new Date(2026, 9, 3), null)).toBe(true)
    expect(matchesRecurrenceForDate(routine, new Date(2026, 9, 4), null)).toBe(true)
  })
  it('stays quiet on the weekend in between', () => {
    expect(matchesRecurrenceForDate(routine, new Date(2026, 9, 10), null)).toBe(false)
    expect(matchesRecurrenceForDate(routine, new Date(2026, 9, 11), null)).toBe(false)
  })
  it('not before it starts', () => {
    expect(matchesRecurrenceForDate(routine, new Date(2026, 7, 22), null)).toBe(false)
  })
})

describe('matchesRecurrenceForDate — a series with a start and an end', () => {
  // Skating: five Tuesdays from Dec 1, so Dec 1 through Dec 29 (Scott, 2026-12-10).
  const skating = makeRoutine({ type: 'weekly', days: ['tue'], start_date: '2026-12-01', end_date: '2026-12-29' })

  it('occurs on each of its days inside the series', () => {
    for (const d of [1, 8, 15, 22, 29]) {
      expect(matchesRecurrenceForDate(skating, new Date(2026, 11, d))).toBe(true)
    }
  })

  it('does not occur before the start or after the end', () => {
    expect(matchesRecurrenceForDate(skating, new Date(2026, 10, 24))).toBe(false)
    expect(matchesRecurrenceForDate(skating, new Date(2027, 0, 5))).toBe(false)
  })

  it('keeps ignoring days that are not its weekday', () => {
    expect(matchesRecurrenceForDate(skating, new Date(2026, 11, 9))).toBe(false)
  })

  it('without dates it repeats with no end, as before', () => {
    const open = makeRoutine({ type: 'weekly', days: ['tue'] })
    expect(matchesRecurrenceForDate(open, new Date(2030, 0, 1))).toBe(true)
  })

  it('ends a daily series on its last day', () => {
    const r = makeRoutine({ type: 'daily', end_date: '2026-12-31' })
    expect(matchesRecurrenceForDate(r, new Date(2026, 11, 31))).toBe(true)
    expect(matchesRecurrenceForDate(r, new Date(2027, 0, 1))).toBe(false)
  })

  it('withinSeries ignores a start date on an after-completion routine', () => {
    expect(withinSeries({ type: 'since_last', interval: 1, unit: 'weeks', start_date: '2027-01-01' }, '2026-12-10')).toBe(true)
    expect(withinSeries({ type: 'since_last', interval: 1, unit: 'weeks', end_date: '2026-12-01' }, '2026-12-10')).toBe(false)
  })
})
