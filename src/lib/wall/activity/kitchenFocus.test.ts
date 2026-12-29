import { describe, expect, it } from 'vitest'
import { kitchenFocus } from './kitchenFocus'
import type { KitchenDay } from './kitchenDay'
import type { CalendarRow } from './overview'

const day: KitchenDay = { date: '2026-02-01', revision: 1, items: [
  { time: 600, len: 120, calendar: true, name: 'Workshop · Arts' },
  { time: 660, len: 90, calendar: true, parallel: true, name: 'Delivery' },
  { time: 720, len: 15, name: 'Pickup · At the gate · Bring water' },
  { time: 735, len: 30, name: 'Lunch · Wash up first' },
  { time: 765, len: 15, name: 'Leave for the pool', calendar: true },
  { time: 780, len: 45, name: 'Swimming class · Pool', calendar: true },
  { time: 1080, len: 30, name: 'Dinner · Soup, bread and butter', calendar: true },
] }
const at = (h: number, m = 0) => new Date(2026, 1, 1, h, m)
const row = (title: string, h: number, m = 0): CalendarRow => ({
  title, key: title, time: h + ':' + m, end: null, sub: null, owners: [], open: null,
  past: false, now: false, at: at(h, m).getTime(),
})
const calendar = { allDay: [], timed: [row('Workshop', 9), row('Swimming', 12, 45), row('Library', 12, 45)] }

describe('Kitchen focus', () => {
  it('leads with the next handoff during a scheduled block and preserves parallel events', () => {
    const view = kitchenFocus(day, calendar, at(11))
    expect(view.headline).toBe('Pickup at 12:00')
    expect(view.reminder).toBe('Bring water')
    expect(view.remaining.map(r => r.title)).toEqual(['Workshop', 'Delivery', 'Leave for the pool', 'Library', 'Swimming class'])
    expect(view.remaining[0].label).toBe('10:00 – 12:00')
    expect(view.tonight).toEqual({ title: 'Soup', sub: 'Bread & butter' })
  })
  it('changes at the boundary and puts earlier steps only in the full day', () => {
    const view = kitchenFocus(day, calendar, at(12, 15))
    expect(view.headline).toBe('Lunch')
    expect(view.after?.time).toBe(765)
    expect(view.remaining[0].title).toBe('Delivery')
    expect(view.timeline[0].past).toBe(true)
    expect(view.reminder).toBe('')
  })
  it('keeps the departure visible when it is time to leave', () => {
    const view = kitchenFocus(day, calendar, at(12, 45))
    expect(view.headline).toBe('Leave for the pool')
    expect(view.after?.time).toBe(780)
  })
  it('never gives dinner a start time', () => {
    const view = kitchenFocus(day, { allDay: [], timed: [] }, at(17))
    expect(view.headline).toBe('Dinner')
    expect(view.label).toBe('Up next')
    expect(view.timeline.some(x => x.time === 1080)).toBe(false)
  })
  it('falls back to family events without a published plan', () => {
    expect(kitchenFocus(null, calendar, at(8)).headline).toBe('Workshop at 9:00')
  })
})
