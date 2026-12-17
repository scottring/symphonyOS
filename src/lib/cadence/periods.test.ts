import { describe, it, expect, beforeEach } from 'vitest'
import { seasonIndex, seasonStart, periodLabel } from './periods'

describe('seasonIndex / seasonStart / seasonEnd', () => {
  // The household's configured seasons (DEFAULT: Spring Mar 1 / Summer Jun 1 /
  // Fall Sep 1 / Winter Dec 1), no longer the meteorological four.
  beforeEach(() => localStorage.clear())

  it('maps dates to the configured seasons', () => {
    expect(seasonIndex(new Date(2026, 0, 15))).toBe(3) // Jan → Winter (started prev Dec 1)
    expect(seasonIndex(new Date(2026, 3, 15))).toBe(0) // Apr → Spring
    expect(seasonIndex(new Date(2026, 6, 8))).toBe(1)  // Jul → Summer
    expect(seasonIndex(new Date(2026, 9, 1))).toBe(2)  // Oct → Fall
    expect(seasonIndex(new Date(2026, 11, 25))).toBe(3) // Dec → Winter (it started Dec 1)
  })

  it('finds the season start, wrapping the year before the first boundary', () => {
    expect(seasonStart(new Date(2026, 6, 8))).toEqual(new Date(2026, 5, 1))    // Jul → Jun 1
    expect(seasonStart(new Date(2026, 11, 25))).toEqual(new Date(2026, 11, 1)) // Dec 25 → Dec 1
    expect(seasonStart(new Date(2026, 11, 1))).toEqual(new Date(2026, 11, 1))  // Dec 1 → itself
    const uneven = [
      { name: 'Deep winter', month: 2, day: 15 }, { name: 'Spring', month: 4, day: 1 },
      { name: 'Summer', month: 7, day: 1 }, { name: 'Fall', month: 10, day: 1 },
    ]
    localStorage.setItem('symphony-seasons', JSON.stringify(uneven))
    expect(seasonStart(new Date(2026, 0, 15))).toEqual(new Date(2025, 9, 1))   // Jan 15 → prev Oct 1
  })

})

describe('periodLabel', () => {
  const july8 = new Date(2026, 6, 8)
  it('names each horizon period', () => {
    expect(periodLabel('month', july8)).toBe('July 2026')
    expect(periodLabel('season', july8)).toBe('Summer 2026')
    expect(periodLabel('year', july8)).toBe('2026')
    expect(periodLabel('someday', july8)).toBeNull()
  })
  it('week label names the week start', () => {
    // Default config: week starts Sunday. Jul 8 2026 is a Wednesday → week of Jul 5.
    expect(periodLabel('week', july8)).toBe('Week of Jul 5')
  })
})
