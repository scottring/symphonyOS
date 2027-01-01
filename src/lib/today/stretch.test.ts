import { describe, expect, it } from 'vitest'
import type { TimelineItem } from '@/types/timeline'
import type { ChangeOp, ChangeSet } from '@/lib/canvas/changeCard'
import { buildStretch, isWeekend, liveStretchAt, stretchFrom, stretchWords, weekendOf, type SavedDay } from './stretch'

const at = (d: number, h: number, m = 0) => new Date(2027, 1, d, h, m)
const item = (id: string, title: string, start: Date | null, end: Date | null = null, over: Partial<TimelineItem> = {}) => ({ id, type: id.split('-')[0], title, startTime: start, endTime: end, completed: false, ...over }) as TimelineItem
// Fri Feb 12 to Sun Feb 14, 2027.
const routine = (d: number) => item('routine-r1', 'Walk the dog', at(d, 8), at(d, 8, 30), { originalRoutine: { id: 'r1' } as TimelineItem['originalRoutine'] })
const saved: SavedDay[] = [
  { ymd: '2027-02-12', items: [item('event-g0', 'Staff meeting', at(12, 10), at(12, 11)), item('event-g1', 'Pizza with Ana', at(12, 18), at(12, 20))], todo: [], allDay: [] },
  { ymd: '2027-02-13', items: [routine(13), item('event-g2', 'Skating', at(13, 10), at(13, 11, 30), { location: 'City rink' })], todo: [item('task-t1', 'Fix the gate', null)], allDay: [] },
  { ymd: '2027-02-14', items: [routine(14)], todo: [], allDay: [{ id: 'event-g9', title: 'Valentine’s Day' }] },
]
const stretch = { from: '2027-02-12', to: '2027-02-14' }
const set = (...ops: Omit<ChangeOp, 'key'>[]): ChangeSet => ({ key: 's', title: '', ops: ops.map((o, i) => ({ ...o, key: `s:${i}` })) }) as ChangeSet
const view = (...ops: Omit<ChangeOp, 'key'>[]) => buildStretch({ stretch, saved, set: ops.length ? set(...ops) : null, today: '2027-02-10' })

describe('which days', () => {
  it('finds the weekend from any day, leaving out what is over', () => {
    expect(weekendOf('2027-02-10', '2027-02-10')).toEqual(stretch)
    expect(weekendOf('2027-02-14', '2027-02-10')).toEqual(stretch)
    expect(weekendOf('2027-02-13', '2027-02-13')).toEqual({ from: '2027-02-13', to: '2027-02-14' })
    expect(weekendOf('2027-02-14', '2027-02-14')).toEqual({ from: '2027-02-19', to: '2027-02-21' })
    expect(isWeekend(stretch)).toBe(true)
    expect(isWeekend({ from: '2027-02-13', to: '2027-02-16' })).toBe(false)
  })
  it('takes two to fourteen real days only', () => {
    expect(stretchFrom('2027-02-12', '2027-02-25')).not.toBeNull()
    expect(stretchFrom('2027-02-12', '2027-02-26')).toBeNull()
    expect(stretchFrom('2027-02-12', '2027-02-12')).toBeNull()
    expect(stretchFrom('2027-02-14', '2027-02-12')).toBeNull()
    expect(stretchFrom('2027-02-28', '2027-02-30')).toBeNull()
    // Across the clocks changing.
    expect(stretchFrom('2027-03-13', '2027-03-15')).not.toBeNull()
    expect(liveStretchAt('/today', '?live=1&from=2027-02-12&to=2027-02-14')).toEqual(stretch)
    expect(liveStretchAt('/today', '?from=2027-02-12&to=2027-02-14')).toBeNull()
  })
  it('names them', () => {
    expect(stretchWords(stretch, '2027-02-10')).toEqual({ title: 'This weekend', dates: 'February 12 to 14' })
    expect(stretchWords(stretch, '2027-02-03').title).toBe('Next weekend')
    expect(stretchWords({ from: '2027-02-26', to: '2027-03-02' }, '2027-02-10')).toEqual({ title: '5 days', dates: 'February 26 to March 2' })
  })
})

describe('the picture', () => {
  it('shows plans, counts routines, and starts Friday in the evening', () => {
    const [fri, sat, sun] = view().days
    expect(fri.cards.map((c) => c.title)).toEqual(['Pizza with Ana'])
    expect(fri.earlier).toBe(1)
    expect(sat.cards.map((c) => c.title)).toEqual(['Skating'])
    expect([sat.routines, sun.routines, sat.changed]).toEqual([1, 1, false])
    expect(sun.allDay[0].title).toBe('Valentine’s Day')
  })
  it('a move between days leaves one and arrives whole on the other', () => {
    const v = view({ op: 'event_move', title: 'Skating', eventId: 'g2', date: '2027-02-14', time: '13:00' })
    expect(v.days[1].cards).toEqual([])
    expect(v.days[2].cards[0]).toMatchObject({ title: 'Skating', itemId: 'event-g2', tag: 'Moved from Saturday', detail: 'Until 2:30 PM · City rink', end: at(14, 14, 30) })
    expect(v.also).toEqual([])
  })
  it('one day’s routine moved stands beside the other day’s own', () => {
    const v = view({ op: 'routine_move', title: 'Walk the dog', routineId: 'r1', date: '2027-02-13', toDate: '2027-02-14', time: '16:00' })
    expect(v.days[1].routines).toBe(0)
    expect(v.days[2].cards[0]).toMatchObject({ tag: 'Moved from Saturday', start: at(14, 16) })
    expect(new Set(v.days[2].day.rows.map((r) => r.key)).size).toBe(v.days[2].day.rows.length)
    expect(v.days[2].routines).toBe(1)
  })
  it('a trip is on each of its days and no others', () => {
    const v = view({ op: 'add', title: 'Cabin', date: '2027-02-13', endsOn: '2027-02-14' })
    expect(v.days.map((d) => d.day.loose.some((l) => l.title === 'Cabin'))).toEqual([false, true, true])
  })
  it('says once what no day shows, and never what one does', () => {
    const v = view(
      { op: 'add', title: 'Pack the sleds', date: '2027-02-11' },
      { op: 'add', title: 'Museum', date: '2027-02-13', time: '14:00', minutes: 90 },
      { op: 'routine_skip', title: 'Walk the dog', routineId: 'r1', date: '2027-02-14' })
    expect(v.also.map((a) => a.title)).toEqual(['Pack the sleds', 'Walk the dog'])
    expect(v.also[1].where).toBe('Skipped Sunday')
    expect(v.days[1].cards.map((c) => c.title)).toEqual(['Skating', 'Museum'])
    expect(v.days[1].changed).toBe(true)
  })
})
