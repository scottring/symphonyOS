import { describe, expect, it } from 'vitest'
import { dayFraction, nowAmong, placeStops, pointAt } from './sunPath'

const at = (h: number, m = 0) => new Date(2026, 11, 4, h, m)

describe('sunPath', () => {
  it('puts 6 AM at the left horizon and 10 PM at the right, clamped beyond', () => {
    expect(dayFraction(at(6))).toBe(0)
    expect(dayFraction(at(22))).toBe(1)
    expect(dayFraction(at(5, 22))).toBe(0)
    expect(dayFraction(at(23, 30))).toBe(1)
    expect(dayFraction(at(14))).toBeCloseTo(0.5)
  })

  it('peaks in the middle of the day', () => {
    const noonish = pointAt(0.5)
    expect(noonish.x).toBeCloseTo(0.5)
    expect(noonish.y).toBeLessThan(pointAt(0.1).y)
    expect(noonish.y).toBeLessThan(pointAt(0.9).y)
  })

  it('orders stops by time and alternates labels of close stops', () => {
    const stops = placeStops([
      { item: 'flight', at: at(17, 10) },
      { item: 'grampappa', at: at(16) },
      { item: 'breakfast', at: at(7) },
    ])
    expect(stops.map((s) => s.item)).toEqual(['breakfast', 'grampappa', 'flight'])
    expect(stops[0].labelAbove).toBe(false)
    expect(stops[1].labelAbove).toBe(false)
    // 4:00 and 5:10 are close on a 16-hour arc: the second label flips.
    expect(stops[2].labelAbove).toBe(true)
  })

  it('keeps now between the right two stops when a crowded day is spread out', () => {
    // The wall on 2026-12-08: at 2:14 the dot sat between 3:00 and 3:30.
    const day = [at(9), at(9, 30), at(14, 10), at(15), at(15, 30), at(16, 30), at(17, 30), at(18), at(18, 30)]
    const stops = placeStops(day.map((d) => ({ item: d, at: d })))
    const where = (now: Date) => nowAmong(stops, (d) => d, now)
    expect(where(at(14, 14))).toBeGreaterThan(stops[2].t)
    expect(where(at(14, 14))).toBeLessThan(stops[3].t)
    expect(where(at(8))).toBeLessThan(stops[0].t)
    expect(where(at(21))).toBeGreaterThanOrEqual(stops[8].t)
    expect(where(at(21))).toBeLessThanOrEqual(1)
    expect(nowAmong([], (d: Date) => d, at(14))).toBeCloseTo(0.5)
  })

  it('keeps crowded evening stops apart, and inside the horizon', () => {
    const stops = placeStops([
      { item: 'a', at: at(19) }, { item: 'b', at: at(19, 30) }, { item: 'c', at: at(21, 45) }, { item: 'd', at: at(21, 50) },
    ])
    for (let i = 1; i < stops.length; i++) expect(stops[i].t - stops[i - 1].t).toBeGreaterThanOrEqual(0.11 - 1e-9)
    expect(stops.at(-1)!.t).toBeLessThanOrEqual(1)
    expect(stops[0].t).toBeGreaterThanOrEqual(0)
  })
})
