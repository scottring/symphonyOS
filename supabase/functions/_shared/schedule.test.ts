import { describe, expect, it } from 'vitest'
import { localDayBounds, localToday, toAppTime } from './schedule.ts'

// Edge functions run on UTC; the household runs on America/New_York. These pin
// the hosted connector's "today" and stored times to the household's clock.
describe('localToday', () => {
  it('is still today at 9:30pm Eastern, after UTC has rolled over', () => {
    expect(localToday(new Date('2026-12-03T02:30:00Z'))).toBe('2026-12-02')
  })
  it('is still yesterday at 11:59pm Eastern in summer', () => {
    expect(localToday(new Date('2026-07-01T03:59:00Z'))).toBe('2026-06-30')
  })
})

describe('localDayBounds', () => {
  it('bounds an Eastern winter day in UTC, end exclusive', () => {
    expect(localDayBounds('2026-12-02')).toEqual({ start: '2026-12-02T05:00:00.000Z', end: '2026-12-03T05:00:00.000Z' })
  })
  it('starts the spring-forward day at EST midnight and ends it at EDT midnight', () => {
    expect(localDayBounds('2026-03-08')).toEqual({ start: '2026-03-08T05:00:00.000Z', end: '2026-03-09T04:00:00.000Z' })
  })
})

describe('toAppTime', () => {
  it('stores a date-only day at Eastern midnight (winter)', () => {
    expect(toAppTime('2026-12-10')).toBe('2026-12-10T05:00:00.000Z')
  })
  it('stores a date-only day at Eastern midnight (summer)', () => {
    expect(toAppTime('2026-07-01')).toBe('2026-07-01T04:00:00.000Z')
  })
  it('uses EST on the spring-forward day, since the change is at 2am', () => {
    expect(toAppTime('2026-03-08')).toBe('2026-03-08T05:00:00.000Z')
  })
  it('reads a time with no offset as Eastern wall-clock time', () => {
    expect(toAppTime('2026-12-10T15:00:00')).toBe('2026-12-10T20:00:00.000Z')
  })
  it('passes through a time that already carries an offset', () => {
    expect(toAppTime('2026-12-10T15:00:00Z')).toBe('2026-12-10T15:00:00Z')
    expect(toAppTime('2026-12-10T15:00:00-05:00')).toBe('2026-12-10T15:00:00-05:00')
  })
  it('passes through empty and non-string values', () => {
    expect(toAppTime('')).toBe('')
    expect(toAppTime(undefined)).toBeUndefined()
    expect(toAppTime(null)).toBeNull()
  })
  it('passes through a value it cannot read instead of throwing (review #3)', () => {
    expect(toAppTime('2026-12-10T15:00:00-05')).toBe('2026-12-10T15:00:00-05')
    expect(toAppTime('2026-12-10T15:00:00z')).toBe('2026-12-10T15:00:00z')
    expect(toAppTime('2026-12-10T99:99')).toBe('2026-12-10T99:99')
  })
})
