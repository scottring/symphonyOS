import { describe, it, expect } from 'vitest'
import { eventsToCache, goneFromCalendar, type CachedEventRow } from './cache.ts'

const row = (over: Partial<CachedEventRow> = {}): CachedEventRow => ({
  user_id: 'u1', google_event_id: 'e1', title: 'Boxing', description: null,
  start_time: '2026-10-13T13:00:00.000Z', end_time: '2026-10-13T14:00:00.000Z', all_day: false,
  location: null, meeting_url: null, calendar_id: 'c1', calendar_name: 'Family', calendar_color: '#336',
  recurring_event_id: null, attendees: [{ email: 'a@x.test', self: true, responseStatus: 'accepted' }],
  updated_at: '2026-10-13T15:00:00.000Z', ...over,
})

// Prod, 2026-10-13: every calendar read rewrote every event (277k updates on
// 1.3k rows). Only what is new or changed is written now.
describe('eventsToCache', () => {
  it('writes a new event', () => {
    expect(eventsToCache([row()], [])).toHaveLength(1)
  })

  it('skips an unchanged event, even when only updated_at and storage formats differ', () => {
    const stored = { ...row(), updated_at: '2026-10-01T00:00:00Z', start_time: '2026-10-13T13:00:00+00:00', end_time: '2026-10-13 14:00:00+00',
      // jsonb hands keys back in its own order
      attendees: [{ self: true, responseStatus: 'accepted', email: 'a@x.test' }] }
    expect(eventsToCache([row()], [stored])).toEqual([])
  })

  it('treats a missing description and an empty one as the same', () => {
    expect(eventsToCache([row({ description: '' })], [row({ description: null })])).toEqual([])
  })

  it('writes an event whose time, title or attendees changed', () => {
    const stored = [row()]
    expect(eventsToCache([row({ start_time: '2026-10-13T13:30:00.000Z' })], stored)).toHaveLength(1)
    expect(eventsToCache([row({ title: 'Boxing (moved)' })], stored)).toHaveLength(1)
    expect(eventsToCache([row({ attendees: [] })], stored)).toHaveLength(1)
  })

  it('only the changed ones of many', () => {
    const stored = [row({ google_event_id: 'a' }), row({ google_event_id: 'b' })]
    const out = eventsToCache([row({ google_event_id: 'a' }), row({ google_event_id: 'b', location: 'Gym' }), row({ google_event_id: 'c' })], stored)
    expect(out.map((r) => r.google_event_id)).toEqual(['b', 'c'])
  })
})

describe('goneFromCalendar', () => {
  const read = { start: '2027-01-01T05:00:00.000Z', end: '2027-01-08T05:00:00.000Z', at: Date.parse('2027-01-01T12:00:00Z') }
  const kept = (o = {}) => ({ id: 'r1', google_event_id: 'e1', calendar_id: 'c1', start_time: '2027-01-01T21:00:00+00:00', end_time: '2027-01-02T01:00:00+00:00', all_day: false, updated_at: '2026-12-30T00:00:00+00:00', ...o })
  const gone = (o = {}, fetched: string[] = [], whole = ['c1']) => goneFromCalendar([kept(o)], new Set(fetched), new Set(whole), read)
  it('forgets an event deleted in the calendar', () => expect(gone()).toEqual(['r1']))
  it('keeps one that came back, or came back on another calendar', () => expect(gone({}, ['e1'])).toEqual([]))
  it('keeps everything from a calendar that was not read in full', () => expect(gone({}, [], [])).toEqual([]))
  it('keeps what reaches outside the range, and what was stored during the read', () => {
    expect(gone({ start_time: '2027-01-01T04:00:00Z' })).toEqual([])
    expect(gone({ end_time: '2027-01-08T06:00:00Z' })).toEqual([])
    expect(gone({ updated_at: '2027-01-01T12:00:01Z' })).toEqual([])
  })
  it('gives an all-day event a day to spare at each edge', () => {
    expect(gone({ all_day: true, start_time: '2027-01-01T05:00:00Z', end_time: '2027-01-02T05:00:00Z' })).toEqual([])
    expect(gone({ all_day: true, start_time: '2027-01-03T00:00:00Z', end_time: '2027-01-04T00:00:00Z' })).toEqual(['r1'])
  })
})
