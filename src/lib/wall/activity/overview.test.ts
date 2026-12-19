import { afterEach, describe, expect, it } from 'vitest'
import type { FamilyMember } from '@/types/family'
import type { WallDayData } from '@/hooks/useWallData'
import type { TownTask } from '@/lib/town/townNotes'
import type { WallTodayRow } from '@/lib/wall/wallMomentsModel'
import { overviewAhead, overviewCalendar, overviewToday } from './overview'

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

describe("the Overview's calendar (2026-12-19)", () => {
  const kids = [{ member: M[0], special: 'Library', tomorrowSpecial: 'Music' }, { member: M[1], special: null, tomorrowSpecial: 'Art' }]
  const at = (h: number, m = 0, d = 17) => new Date(2026, 11, d, h, m).getTime()
  const timed = (id: string, kind: string, time: string, title: string, start: number, o: Partial<WallTodayRow> = {}) => ({ ...row(id, kind, time, title, false), startsAt: start, ...o }) as WallTodayRow
  const item = (id: string, type: string, title: string, o = {}) => ({ id, type, title, startTime: null, completed: false, ...o })
  const day = (d: number, items: object[]) => ({ date: new Date(2026, 11, d), isToday: d === 17, items: { all: items } }) as unknown as WallDayData
  const days = [
    day(17, [item('event-b', 'event', 'Winter break starts', { allDay: true }), item('event-s', 'event', 'Specials — Liam: Library', { allDay: true }), item('task-a', 'task', 'All-day errand', { allDay: true }), item('event-t', 'event', 'Recital', { startTime: new Date(at(19)) })]),
    day(18, [item('event-g', 'event', 'Grandma visiting', { allDay: true })]),
  ]
  it('has every timed thing in time order, what is over kept, and one row for one thing on two lists', () => {
    const out = overviewCalendar({
      rows: [
        timed('event-t', 'event', '7p', 'Recital', at(19), { end: '8:30p', sub: 'School hall', owners: ['mi'] }),
        timed('routine-w', 'routine', '7a', 'Wake up', at(7), { past: true, owners: ['li'] }),
        timed('routine-w2', 'routine', '7a', 'Wake up', at(7), { past: true, owners: ['mi'] }),
        timed('task-p', 'task', '5:15p', 'Pick up the cake', at(17, 15), { now: true }),
      ],
      days, kids, tasks: [], members: M, now, day: 'today',
    })
    expect(out.timed.map((r) => [r.time, r.title, r.past])).toEqual([['7:00', 'Wake up', true], ['5:15', 'Pick up the cake', false], ['7:00', 'Recital', false]])
    expect(out.timed[0]).toMatchObject({ ids: ['routine-w', 'routine-w2'], owners: ['li', 'mi'], kind: 'routine' })
    expect(out.timed[1]).toMatchObject({ ids: ['task-p'], now: true, end: null })
    expect(out.timed[2]).toMatchObject({ ids: [], end: '8:30', sub: 'School hall', owners: ['mi'], open: 'event-t' })
  })
  it('has the day’s all-day events and each child’s special day, not a specials event or an all-day task', () => {
    const out = overviewCalendar({ rows: [], days, kids, tasks: [], members: M, now, day: 'today' })
    expect(out.allDay.map((a) => [a.title, a.owners])).toEqual([['Winter break starts', []], ['Liam: Library', ['li']]])
  })
  it('never names health, money or work things', () => {
    const t = [task('h', 'Call the doctor', { place: 'appt', scheduledFor: new Date(2026, 11, 17) })]
    const out = overviewCalendar({ rows: [timed('task-h', 'task', '7p', 'Call the doctor', at(19))], days: [day(17, [item('task-h', 'event', 'Call the doctor', { allDay: true })])], kids: [], tasks: t, members: M, now, day: 'today' })
    expect(out).toEqual({ allDay: [], timed: [] })
  })
  it('tomorrow: its own all-day things and specials, nothing over and nothing now', () => {
    const out = overviewCalendar({ rows: [timed('event-s', 'event', '4p', 'Soccer', at(16, 0, 18), { past: true, now: true })], days, kids, tasks: [], members: M, now, day: 'tomorrow' })
    expect(out.allDay.map((a) => a.title)).toEqual(['Grandma visiting', 'Liam: Music', 'Mia: Art'])
    expect(out.timed).toMatchObject([{ title: 'Soccer', past: false, now: false }])
  })
  it('orders by the clock when a row has no start time', () => {
    const out = overviewCalendar({ rows: [row('event-b', 'event', '1:30p', 'Lunch', false), row('event-a', 'event', '9a', 'Market', false)], days: [], kids: [], tasks: [], members: M, now, day: 'today' })
    expect(out.timed.map((r) => r.title)).toEqual(['Market', 'Lunch'])
  })
})
