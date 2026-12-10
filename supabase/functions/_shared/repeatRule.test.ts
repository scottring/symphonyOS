import { describe, expect, it } from 'vitest'
import { matchesRecurrenceForDate } from '@/lib/routineUtils'
import type { RecurrencePattern, Routine } from '@/types/actionable'
import { addDays, describePattern, nextOccurrences, nthOccurrence, occursOn, toPattern, type StoredPattern } from './repeatRule.ts'

const TODAY = '2026-12-10' // a Thursday

function built(input: Parameters<typeof toPattern>[0]): StoredPattern {
  const r = toPattern(input, TODAY)
  if ('error' in r) throw new Error(r.error)
  return r.pattern
}

describe('toPattern', () => {
  it('skating: five Tuesdays from Dec 1 end on Dec 29', () => {
    const p = built({ frequency: 'weekly', days: ['Tuesday'], starts_on: '2026-12-01', times: 5 })
    expect(p).toEqual({ type: 'weekly', days: ['tue'], start_date: '2026-12-01', end_date: '2026-12-29' })
    expect(describePattern(p)).toBe('Every Tue from Tue, Dec 1 until Tue, Dec 29')
  })

  it('weekdays are Monday to Friday, starting today by default', () => {
    expect(built({ frequency: 'weekdays' })).toEqual({ type: 'weekly', days: ['mon', 'tue', 'wed', 'thu', 'fri'], start_date: TODAY })
  })

  it('weekly with no days takes the start day', () => {
    expect(built({ frequency: 'weekly' }).days).toEqual(['thu'])
  })

  it('monthly defaults to the start date and keeps an end date', () => {
    expect(built({ frequency: 'monthly', ends_on: '2027-06-30' })).toEqual({ type: 'monthly', day_of_month: 10, start_date: TODAY, end_date: '2027-06-30' })
  })

  it('every other week is stored as an interval from the start', () => {
    const p = built({ frequency: 'weekly', days: ['sat'], every: 2, starts_on: '2026-12-12' })
    expect(p).toMatchObject({ interval: 2, start_date: '2026-12-12' })
    expect(nextOccurrences(p, TODAY, 3)).toEqual(['2026-12-12', '2026-12-26', '2027-01-09'])
  })

  it('refuses what it cannot store honestly', () => {
    expect(toPattern({ frequency: 'weekly', days: ['funday'] }, TODAY)).toEqual({ error: '"funday" is not a day of the week' })
    expect(toPattern({ frequency: 'daily', ends_on: '2026-12-01' }, TODAY)).toEqual({ error: 'ends_on is before starts_on' })
    expect(toPattern({ frequency: 'daily', ends_on: '2026-12-20', times: 3 }, TODAY)).toHaveProperty('error')
    expect(toPattern({ frequency: 'monthly', every: 2 }, TODAY)).toHaveProperty('error')
    expect(toPattern({ frequency: 'daily', starts_on: '2026-02-30' }, TODAY)).toHaveProperty('error')
    // A Monday-only rule inside one Tuesday-to-Sunday stretch never happens.
    expect(toPattern({ frequency: 'weekly', days: ['mon'], starts_on: '2026-12-15', ends_on: '2026-12-20' }, TODAY)).toHaveProperty('error')
  })
})

describe('occursOn agrees with the app (routineUtils.matchesRecurrenceForDate)', () => {
  const patterns: StoredPattern[] = [
    built({ frequency: 'weekly', days: ['tue'], starts_on: '2026-12-01', times: 5 }),
    built({ frequency: 'weekdays', starts_on: '2026-12-07' }),
    built({ frequency: 'daily', every: 3, starts_on: '2026-12-02', ends_on: '2027-01-15' }),
    built({ frequency: 'weekly', days: ['mon', 'thu'], every: 2, starts_on: '2026-12-03' }),
    built({ frequency: 'monthly', day_of_month: 31, starts_on: '2026-11-01' }),
    { type: 'weekly', days: ['wed'] }, // made in the app: no start or end
  ]

  it.each(patterns.map((p) => [describePattern(p), p] as const))('%s', (_name, p) => {
    const routine = { recurrence_pattern: p as RecurrencePattern } as Routine
    for (let i = -20; i < 120; i++) {
      const ymd = addDays(TODAY, i)
      const [y, m, d] = ymd.split('-').map(Number)
      expect(occursOn(p, ymd), ymd).toBe(matchesRecurrenceForDate(routine, new Date(y, m - 1, d)))
    }
  })

  it('answers null for rules it does not work out', () => {
    expect(occursOn({ type: 'weekend' }, TODAY)).toBeNull()
    expect(occursOn({ type: 'monthly', week_of_month: 1, day_of_week: 'fri' }, TODAY)).toBeNull()
    expect(occursOn({ type: 'since_last', interval: 1, unit: 'weeks' }, TODAY)).toBeNull()
  })
})

describe('nthOccurrence', () => {
  it('counts from the start day, inclusive', () => {
    expect(nthOccurrence({ type: 'daily', start_date: '2026-12-10' }, 1)).toBe('2026-12-10')
    expect(nthOccurrence({ type: 'daily', start_date: '2026-12-10' }, 3)).toBe('2026-12-12')
  })

  it('stops at the end date', () => {
    expect(nthOccurrence({ type: 'daily', start_date: '2026-12-10', end_date: '2026-12-11' }, 3)).toBeNull()
  })
})
