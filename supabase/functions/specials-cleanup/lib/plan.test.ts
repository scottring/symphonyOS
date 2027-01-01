import { describe, expect, it } from 'vitest'
import { planCleanup, type EventRow } from './plan'

const ev = (id: string, title: string, start: string, end: string, over: Partial<EventRow> = {}): EventRow => ({
  google_event_id: id, title, start_time: `${start}T12:00:00.000Z`, end_time: `${end}T12:00:00.000Z`, all_day: true, recurring_event_id: 'series', ...over,
})
const brk = ev('brk', 'School Winter Break', '2026-12-23', '2027-01-04', { recurring_event_id: null })
const thu = ev('thu', 'Specials — Ella: PE · Kaleb: Music', '2026-12-31', '2027-01-01')
const fri = ev('fri', 'Specials — Ella: Art · Kaleb: PE', '2027-01-01', '2027-01-02')
const mon = ev('mon', 'Specials — Ella: Visual Art · Kaleb: PE', '2027-01-04', '2027-01-05')
const ids = (rows: { event_id: string }[]) => rows.map((r) => r.event_id)

describe('planCleanup', () => {
  it('removes specials in the break from today on, never the first day back', () => {
    expect(ids(planCleanup([brk, thu, fri, mon], [], '2026-12-31', true).remove)).toEqual(['thu', 'fri'])
    expect(ids(planCleanup([brk, thu, fri, mon], [], '2027-01-01', true).remove)).toEqual(['fri'])
  })

  it('touches nothing but repeating all-day specials', () => {
    const others = [
      ev('dentist', 'Dentist', '2026-12-31', '2027-01-01'),
      ev('one-off', 'Specials — Ella: PE', '2026-12-31', '2027-01-01', { recurring_event_id: null }),
      ev('timed', 'Specials — Ella: PE', '2026-12-31', '2026-12-31', { all_day: false }),
      ev('words', 'Specials — rotation changes', '2026-12-31', '2027-01-01'),
    ]
    expect(planCleanup([brk, ...others], [], '2026-12-31', true).remove).toEqual([])
  })

  it('leaves one a person put back', () => {
    expect(planCleanup([brk, thu], [{ event_id: 'thu', day: '2026-12-31', restored_at: null }], '2026-12-31', true)).toEqual({ remove: [], restore: [] })
  })

  it('puts a special back when its closure goes away, only after a whole read', () => {
    const removed = [{ event_id: 'fri', day: '2027-01-01', restored_at: null }]
    expect(ids(planCleanup([mon], removed, '2026-12-31', true).restore)).toEqual(['fri'])
    expect(planCleanup([mon], removed, '2026-12-31', false).restore).toEqual([])
  })

  it('removes again when the closure returns after a restore', () => {
    const removed = [{ event_id: 'fri', day: '2027-01-01', restored_at: '2026-12-30T00:00:00Z' }]
    expect(ids(planCleanup([brk, fri], removed, '2026-12-31', true).remove)).toEqual(['fri'])
  })
})
