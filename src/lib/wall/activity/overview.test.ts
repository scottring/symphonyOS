import { afterEach, describe, expect, it } from 'vitest'
import type { FamilyMember } from '@/types/family'
import type { WallDayData } from '@/hooks/useWallData'
import type { TownTask } from '@/lib/town/townNotes'
import type { WallTodayRow } from '@/lib/wall/wallMomentsModel'
import { overviewAhead, overviewToday } from './overview'

const now = new Date(2026, 11, 17, 18, 0) // a Thursday
const M = [{ id: 'li', name: 'Liam' }, { id: 'mi', name: 'Mia' }] as FamilyMember[]
const row = (id: string, kind: string, time: string, title: string, past: boolean, owners: string[] = []) => ({ id, kind, time, title, past, owners, end: null, sub: null, now: false }) as WallTodayRow
const task = (id: string, title: string, o: Partial<TownTask> = {}): TownTask => ({ id, title, place: null, ...o })
afterEach(() => localStorage.clear())

describe("the Overview's today", () => {
  it('has what is ahead, what is late and what nobody ticked, and drops an appointment that is over', () => {
    const out = overviewToday({
      rows: [row('event-box', 'event', '9a', 'Boxing', true), row('routine-pick', 'routine', '5:15p', 'Pick up the kids', true), row('event-x', 'event', '7p', 'Recital', false)],
      anytime: [{ title: 'Paper mail', owners: [], ids: ['routine-mail'] }, { title: 'Sign the form', owners: ['li'], ids: ['task-form'] }],
      tasks: [task('old', 'Fix the latch', { scheduledFor: new Date(2026, 11, 8) }), task('due', 'Order skates', { dueOn: new Date(2026, 11, 17) }), task('soon', 'Not yet', { dueOn: new Date(2026, 11, 19) })],
      now,
    })
    expect(out.map((r) => [r.time, r.title, r.note])).toEqual([
      ['7:00', 'Recital', null], [null, 'Fix the latch', 'Was due December 8'], [null, 'Pick up the kids', 'Was 5:15'],
      [null, 'Order skates', 'Due today'], [null, 'Sign the form', null], [null, 'Paper mail', null],
    ])
    expect(out[0].ids).toEqual([]) // an appointment has nothing to tick
  })
  it('says the same thing on two lists once, and one tick does both', () => {
    const out = overviewToday({ rows: [row('routine-a', 'routine', '6:45p', 'Puzzles', false, ['li']), row('routine-b', 'routine', '6:45p', 'Puzzles', false, ['mi'])], anytime: [], tasks: [], now })
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ ids: ['routine-a', 'routine-b'], owners: ['li', 'mi'] })
  })
  it('never names health, money or work things, late or not', () => {
    const t = [task('h', 'Call the doctor', { place: 'appt', scheduledFor: new Date(2026, 11, 16) })]
    expect(overviewToday({ rows: [row('task-h', 'task', '7p', 'Call the doctor', false)], anytime: [], tasks: t, now })).toEqual([])
  })
})

describe("the Overview's days ahead", () => {
  const item = (id: string, type: string, title: string, start: Date | null, o = {}) => ({ id, type, title, startTime: start, completed: false, ...o })
  const day = (d: number, items: object[]) => ({ date: new Date(2026, 11, d), isToday: d === 17, items: { all: items } }) as unknown as WallDayData
  it('has appointments and dated tasks by day, not routines, specials or today', () => {
    const out = overviewAhead({
      days: [
        day(17, [item('event-t', 'event', 'Today’s', new Date(2026, 11, 17, 19))]),
        day(18, [item('routine-r', 'routine', 'Laundry', null), item('event-s', 'event', 'Specials — Liam: Art', null, { allDay: true }), item('event-b', 'event', 'Winter break', null, { allDay: true }), item('event-g', 'event', 'Grandpa', new Date(2026, 11, 18, 16))]),
        day(19, [item('event-b2', 'event', 'Winter break', null, { allDay: true }), item('task-c', 'task', 'Clinic visit', new Date(2026, 11, 19, 9))]),
      ],
      tasks: [task('due', 'Order skates', { dueOn: new Date(2026, 11, 18) }), task('c', 'Clinic visit', { place: 'appt', scheduledFor: new Date(2026, 11, 19, 9) }), task('far', 'Far off', { dueOn: new Date(2027, 0, 11) })],
      members: M, now,
    })
    expect(out.map((r) => [r.time, r.title])).toEqual([['Fri', 'Winter break'], ['Fri 4:00', 'Grandpa'], ['Fri', 'Order skates']])
  })
})
