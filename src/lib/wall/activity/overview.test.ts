import { afterEach, describe, expect, it } from 'vitest'
import type { FamilyMember } from '@/types/family'
import type { WallDayData } from '@/hooks/useWallData'
import type { TownTask } from '@/lib/town/townNotes'
import type { WallTodayRow } from '@/lib/wall/wallMomentsModel'
import { houseTodo, overviewCalendar, overviewComing, overviewToday } from './overview'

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
  it('houseTodo: timed chores first in time order (open, then gone by as "Was"), then the untimed; no appointment', () => {
    const at = (h: number, m = 0) => new Date(2026, 11, 17, h, m).getTime()
    const rows = [
      { ...row('event-x', 'event', '7p', 'Recital', false), startsAt: at(19) },
      { ...row('task-t', 'task', '7p', 'Call grandma', false), startsAt: at(19) },
      { ...row('routine-w', 'routine', '7:30a', 'Weekend wake up', true), startsAt: at(7, 30) },
      { ...row('routine-c', 'routine', '6:30p', 'Tidy together', false), startsAt: at(18, 30) },
    ] as WallTodayRow[]
    const out = houseTodo(overviewToday({ rows, anytime: [{ title: 'Sign the form', owners: [], ids: ['task-form'] }, { title: 'Paper mail', owners: [], ids: ['routine-mail'] }], tasks: [], now }))
    expect(out.map((r) => [r.time, r.note, r.title])).toEqual([
      [null, 'Was 7:30', 'Weekend wake up'], ['6:30', null, 'Tidy together'], ['7:00', null, 'Call grandma'], [null, null, 'Sign the form'], [null, null, 'Paper mail'],
    ])
  })
  it('keeps gifts out of the kitchen list and count, even when overdue or timed', () => {
    const tasks = [task('g', 'Surprise', { place: 'gifts', dueOn: new Date(2026, 11, 14) })]
    const rows = [row('task-g', 'task', '7p', 'Surprise', false)]
    expect(overviewToday({ rows, anytime: [{ title: 'Surprise', owners: [], ids: ['task-g'] }], tasks, now })).toEqual([])
  })
  it('never names health, money or work things, late or not', () => {
    const t = [task('h', 'Call the doctor', { place: 'appt', scheduledFor: new Date(2026, 11, 16) })]
    expect(overviewToday({ rows: [row('task-h', 'task', '7p', 'Call the doctor', false)], anytime: [], tasks: t, now })).toEqual([])
  })
})

describe('Coming up (2026-12-19)', () => {
  const item = (id: string, type: string, title: string, start: Date | null, o = {}) => ({ id, type, title, startTime: start, completed: false, ...o })
  const day = (d: number, items: object[]) => ({ date: new Date(2026, 11, d), isToday: d === 17, items: { all: items } }) as unknown as WallDayData
  const days = [
    day(17, [item('event-t', 'event', 'Today’s', new Date(2026, 11, 17, 19))]),
    day(18, [
      item('routine-r', 'routine', 'Laundry', null), item('task-chore', 'task', 'Sweep', null, { category: 'chore' }),
      item('task-skate', 'task', 'Ice skating', new Date(2026, 11, 18, 16), { category: 'activity' }),
      item('event-g', 'event', 'Grandpa', new Date(2026, 11, 18, 9)),
      item('event-s', 'event', 'Specials — Liam: Art · Mia: Music', null, { allDay: true }),
      item('event-b', 'event', 'Winter break', null, { allDay: true }),
      item('task-c', 'task', 'Clinic visit', new Date(2026, 11, 18, 11), { category: 'event' }),
    ]),
    day(19, []),
    day(20, [item('event-a', 'event', 'Grandpa', new Date(2026, 11, 20, 9)), item('event-a2', 'event', 'Grandpa', new Date(2026, 11, 20, 9))]),
    day(30, [item('event-far', 'event', 'Too far', null, { allDay: true })]),
  ]
  const tasks = [task('c', 'Clinic visit', { place: 'appt' })]
  it('has events, activity tasks and kids’ special days; no chores or routines; off-wall dropped; all-day first, then by the clock; empty days skipped', () => {
    const out = overviewComing({ days, tasks, members: M, now, from: 1 })
    expect(out.map((d) => d.label)).toEqual(['Fri 18', 'Sun 20'])
    expect(out[0].items.map((i) => [i.time, i.title])).toEqual([[null, 'Liam: Art'], [null, 'Mia: Music'], [null, 'Winter break'], ['9:00', 'Grandpa'], ['4:00', 'Ice skating']])
    expect(out[0].items.find((i) => i.title === 'Liam: Art')).toMatchObject({ owners: ['li'], open: null })
    expect(out[0].items.find((i) => i.title === 'Ice skating')?.open).toBe('task-skate')
  })
  it('merges the same thing on two lists, and starts later at night', () => {
    expect(overviewComing({ days, tasks, members: M, now, from: 1 })[1].items).toHaveLength(1)
    expect(overviewComing({ days, tasks, members: M, now, from: 2 }).map((d) => d.label)).toEqual(['Sun 20'])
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
  it('has appointments only, in time order, what is over kept, and one row for one thing on two lists; no routine or task', () => {
    const out = overviewCalendar({
      rows: [
        timed('event-t', 'event', '7p', 'Recital', at(19), { end: '8:30p', sub: 'School hall', owners: ['mi'] }),
        timed('event-w', 'event', '7a', 'Dentist', at(7), { past: true, owners: ['li'] }),
        timed('event-w2', 'event', '7a', 'Dentist', at(7), { past: true, owners: ['mi'] }),
        timed('routine-w', 'routine', '7:30a', 'Weekend wake up', at(7, 30), { past: true }),
        timed('task-c', 'task', '8a', 'Clothes downstairs', at(8)),
        timed('routine-p', 'routine', '5:15p', 'Tidy together', at(17, 15), { now: true }),
      ],
      days, kids, tasks: [], members: M, now, day: 'today',
    })
    expect(out.timed.map((r) => [r.time, r.title, r.past])).toEqual([['7:00', 'Dentist', true], ['7:00', 'Recital', false]])
    expect(out.timed[0].owners).toEqual(['li', 'mi'])
    expect(out.timed[1]).toMatchObject({ end: '8:30', sub: 'School hall', owners: ['mi'], open: 'event-t' })
    const tomorrow = overviewCalendar({ rows: [timed('routine-w', 'routine', '7a', 'Weekend wake up', at(7, 0, 18)), timed('task-c', 'task', '8a', 'Clothes downstairs', at(8, 0, 18))], days, kids, tasks: [], members: M, now, day: 'tomorrow' })
    expect(tomorrow.timed).toEqual([])
  })
  it('has a task marked as an activity, like the kids\' skating, and keeps it off the House to-dos (Scott, 2026-12-19)', () => {
    const rows = [
      timed('task-s', 'task', '5p', 'Ice skating', at(17), { category: 'activity', end: '6p' }),
      timed('task-d', 'task', '6p', 'Empty the dishwasher', at(18), { category: 'chore' }),
    ]
    const out = overviewCalendar({ rows, days, kids, tasks: [], members: M, now, day: 'today' })
    expect(out.timed.map((r) => r.title)).toEqual(['Ice skating'])
    const todo = houseTodo(overviewToday({ rows, anytime: [], tasks: [], now }))
    expect(todo.map((r) => r.title)).toEqual(['Empty the dishwasher'])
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
