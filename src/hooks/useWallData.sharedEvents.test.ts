// An event on a private calendar reaches the wall only when someone tagged it
// Family or shared it (2026-12-07); the rest of that calendar never does.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CalendarEvent } from '@/hooks/useGoogleCalendar'
import { fetchSharedEvents, type WallEventNote } from './useWallData'

const db = vi.hoisted(() => ({ cached: [] as { google_event_id: string }[], invoke: vi.fn() }))
vi.mock('@/lib/supabase', () => {
  const chain: Record<string, unknown> = {}
  for (const m of ['select', 'in', 'gte']) chain[m] = () => chain
  chain.lte = () => Promise.resolve({ data: db.cached, error: null })
  return { supabase: { from: () => chain, functions: { invoke: db.invoke } } }
})

const note = (id: string, over: Partial<WallEventNote> = {}): WallEventNote => ({ google_event_id: id, is_free: false, assigned_to: null, shared_with_family: false, context: null, ...over })
const ev = (id: string) => ({ google_event_id: id, title: id }) as unknown as CalendarEvent
const from = new Date(2026, 11, 7), to = new Date(2026, 11, 14)

describe('fetchSharedEvents', () => {
  beforeEach(() => { db.cached = []; db.invoke.mockReset() })

  it('keeps the shared and the Family-tagged, and drops everything else private', async () => {
    db.cached = [{ google_event_id: 'bath' }]
    db.invoke.mockResolvedValue({ data: { events: ['bath', 'plumber', 'therapy', 'work-tagged', 'swim'].map(ev) } })
    const notes = [note('bath', { shared_with_family: true }), note('plumber', { context: 'family' }), note('therapy', { assigned_to: 's' }), note('work-tagged', { context: 'work' }), note('swim', { context: 'family' })]
    const got = await fetchSharedEvents(notes, [ev('swim')], from, to)
    expect(got.map((e) => e.google_event_id)).toEqual(['bath', 'plumber'])
  })

  it('doesn’t read the private calendars on a week with nothing shared', async () => {
    expect(await fetchSharedEvents([note('old', { shared_with_family: true })], [], from, to)).toEqual([])
    expect(await fetchSharedEvents([note('x')], [], from, to)).toEqual([])
    expect(db.invoke).not.toHaveBeenCalled()
  })

  it('a failed read leaves the family calendars standing', async () => {
    db.cached = [{ google_event_id: 'bath' }]
    db.invoke.mockRejectedValue(new Error('offline'))
    expect(await fetchSharedEvents([note('bath', { shared_with_family: true })], [], from, to)).toEqual([])
  })
})
