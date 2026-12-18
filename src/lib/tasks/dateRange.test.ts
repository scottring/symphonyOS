import { describe, expect, it } from 'vitest'
import { covers, isRange, lastDayOf, rangeLabel } from './dateRange'

const d = (y: number, m: number, day: number, h = 0) => new Date(y, m - 1, day, h)

describe('date ranges', () => {
  const trip = { scheduledFor: d(2026, 12, 24, 0), endsOn: d(2026, 12, 27) }

  it('covers each of its days and no others', () => {
    expect(covers(trip, d(2026, 12, 23, 12))).toBe(false)
    expect(covers(trip, d(2026, 12, 24, 18))).toBe(true)
    expect(covers(trip, d(2026, 12, 27, 23))).toBe(true)
    expect(covers(trip, d(2026, 12, 28))).toBe(false)
  })

  it('treats one day, no day, and an end before the start as no range', () => {
    expect(isRange({ scheduledFor: d(2026, 12, 24, 9) })).toBe(false)
    expect(covers({ scheduledFor: d(2026, 12, 24, 9) }, d(2026, 12, 24))).toBe(true)
    expect(lastDayOf({})).toBeNull()
    expect(isRange({ scheduledFor: d(2026, 12, 24), endsOn: d(2026, 12, 20) })).toBe(false)
  })

  it('says its days', () => {
    expect(rangeLabel(trip)).toBe('Dec 24–27')
    expect(rangeLabel({ scheduledFor: d(2026, 12, 30), endsOn: d(2027, 1, 2) })).toBe('Dec 30 – Jan 2')
    expect(rangeLabel({ scheduledFor: d(2026, 12, 30) })).toBeNull()
  })
})
