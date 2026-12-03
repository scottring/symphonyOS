import { describe, it, expect } from 'vitest'
import type { Routine } from '@/types/actionable'
import type { FamilyMember } from '@/types/family'
import { jobPicture, wallJobs, dueJobs, type WallJob } from './wallJobs'

const ella = { id: 'ella', name: 'Ella', initials: 'EL', color: 'teal' } as FamilyMember
const kaleb = { id: 'kaleb', name: 'Kaleb', initials: 'KA', color: 'orange' } as FamilyMember
const kids = [ella, kaleb]
const date = new Date(2026, 11, 2, 9, 0) // Wed 2 Dec 2026

let seq = 0
function routine(over: Partial<Routine> = {}): Routine {
  return {
    id: `r-${++seq}`, user_id: 'u', name: 'Routine', description: null,
    default_assignee: null, assigned_to: null, assigned_to_all: null,
    visibility: 'active', paused_until: null,
    recurrence_pattern: { type: 'daily' }, time_of_day: null,
    raw_input: null, show_on_timeline: true, scope: 'household', context: 'family',
    created_at: '', updated_at: '',
    ...over,
  } as Routine
}
const weekdays = { type: 'weekly' as const, days: ['mon', 'tue', 'wed', 'thu', 'fri'] }

describe('jobPicture: a job is a routine whose name has a picture', () => {
  it('matches in order, so the more particular picture wins', () => {
    expect(jobPicture('Feed Jax AM Meal')).toBe('jax')
    expect(jobPicture('Kids clean out book bags')).toBe('bookbag')
    expect(jobPicture('Bag packed: homework folder, take-home folder')).toBe('backpack')
    expect(jobPicture('Clean up your place, dishes away')).toBe('plate')
    expect(jobPicture('Dirty clothes in the hamper')).toBe('clothes')
    expect(jobPicture('Kids Bedtime routine')).toBe('bedtime')
    expect(jobPicture('Make bed and straighten room')).toBe('bed')
    expect(jobPicture('Tidy together: living room, kitchen, porch')).toBe('broom')
  })

  // Scott, 2026-12-02: the living room morning and evening, Kaleb's laundry
  // to the basement, clearing and setting the dinner table.
  it('Scott’s new jobs each get their picture', () => {
    expect(jobPicture('Straighten up the living room')).toBe('broom')
    expect(jobPicture('Clothes and sheets down to the basement')).toBe('clothes')
    expect(jobPicture('Sheets to the basement')).toBe('clothes')
    expect(jobPicture('Clear off and wipe the dinner table')).toBe('plate')
    expect(jobPicture('Set the table for dinner')).toBe('table')
    expect(jobPicture('Set table')).toBe('table')
  })

  it('has no picture for things that are not chores', () => {
    expect(jobPicture('Get dressed')).toBeNull()
    expect(jobPicture('Puzzle Trail: 1 round')).toBeNull()
    expect(jobPicture('Kaleb haircut every 6 weeks')).toBeNull()
    expect(jobPicture('Food shopping')).toBeNull()
    // Final review: feeding something else is not Jax (no pill comic).
    expect(jobPicture('Feed the fish')).toBeNull()
  })
})

describe('wallJobs: each kid’s jobs today', () => {
  it('a kid’s Jax routine is a job with its time', () => {
    const m = wallJobs({ routines: [routine({ id: 'jaxam', name: 'Feed Jax AM Meal', assigned_to_all: ['ella'], time_of_day: '07:00:00' })], kids, date })
    expect(m.kids.map((k) => k.member.id)).toEqual(['ella', 'kaleb'])
    expect(m.kids[0].jobs).toEqual([{ id: 'jaxam', parentId: null, title: 'Feed Jax AM Meal', picture: 'jax', kidIds: ['ella'], time: '07:00', when: '7:00', minutes: 420 }])
    expect(m.kids[1].jobs).toEqual([])
  })

  it('a job only a parent does is not on the wall', () => {
    const parent = routine({ id: 'jaxpm', name: 'Jax Evening Routine', time_of_day: '18:00:00', visibility: 'reference' })
    const walk = routine({ name: 'Walk Jax', parent_routine_id: 'jaxpm', assigned_to: 'scott', assigned_to_all: ['scott'] })
    const m = wallJobs({ routines: [parent, walk], kids, date })
    expect(m.kids.flatMap((k) => k.jobs)).toEqual([])
  })

  it('a kid’s step under an unassigned parent is a job, with the parent’s time', () => {
    const parent = routine({ id: 'sm', name: 'School morning', time_of_day: '06:45:00', recurrence_pattern: weekdays })
    const bed = routine({ id: 'bed', name: 'Make bed and straighten room', parent_routine_id: 'sm', assigned_to_all: ['ella', 'kaleb'], recurrence_pattern: weekdays })
    const dressed = routine({ name: 'Get dressed', parent_routine_id: 'sm', assigned_to_all: ['ella', 'kaleb'], recurrence_pattern: weekdays })
    const m = wallJobs({ routines: [parent, bed, dressed], kids, date })
    expect(m.kids[0].jobs.map((j) => [j.id, j.parentId, j.time, j.picture])).toEqual([['bed', 'sm', '06:45', 'bed']])
    expect(m.kids[1].jobs.map((j) => j.id)).toEqual(['bed'])
  })

  it('leaves out what is off the wall, resting, or not today', () => {
    const m = wallJobs({
      routines: [
        routine({ name: 'Kids Bedtime routine', assigned_to_all: ['ella'], show_on_kiosk: false }),
        routine({ name: 'Tidy bedrooms', assigned_to_all: ['ella'], visibility: 'reference', paused_until: '2026-12-10T00:00:00Z' }),
        routine({ name: 'Feed Jax', assigned_to_all: ['ella'], background: true }),
        routine({ name: 'Tidy together', assigned_to_all: ['ella'], recurrence_pattern: { type: 'weekly', days: ['sat'] } }),
      ],
      kids, date,
    })
    expect(m.kids[0].jobs).toEqual([])
  })

  it('a job with no time says when by its picture, and sorts after the timed ones', () => {
    const m = wallJobs({
      routines: [
        routine({ id: 'plate', name: 'Plate to the sink', assigned_to: 'ella' }),
        routine({ id: 'tidy', name: 'Tidy bedrooms', assigned_to: 'ella' }),
        routine({ id: 'jax', name: 'Feed Jax', assigned_to: 'ella', time_of_day: '18:00:00' }),
      ],
      kids, date,
    })
    expect(m.kids[0].jobs.map((j) => [j.id, j.when])).toEqual([['jax', '6:00'], ['plate', 'After dinner'], ['tidy', 'Anytime']])
  })

  // Scott, 2026-12-02: ten jobs a day is too many cards; a job whose time
  // has gone by leaves the board (half an hour after its time, when it stops
  // leading Home). A job with no time stays all day.
  it('with now, a timed job leaves the board half an hour after its time', () => {
    const routines = [
      routine({ id: 'am', name: 'Feed Jax AM Meal', assigned_to: 'ella', time_of_day: '07:00:00' }),
      routine({ id: 'set', name: 'Set the table for dinner', assigned_to: 'ella', time_of_day: '17:50:00' }),
      routine({ id: 'tidy', name: 'Tidy bedrooms', assigned_to: 'ella' }),
    ]
    const ids = (now: Date) => wallJobs({ routines, kids, date: now, now }).kids[0].jobs.map((j) => j.id)
    expect(ids(new Date(2026, 11, 2, 7, 29))).toEqual(['am', 'set', 'tidy'])
    expect(ids(new Date(2026, 11, 2, 7, 30))).toEqual(['set', 'tidy'])
    expect(ids(new Date(2026, 11, 2, 18, 20))).toEqual(['tidy'])
    // Without now, the whole day (the tests above, the preview).
    expect(wallJobs({ routines, kids, date: new Date(2026, 11, 2, 18, 20) }).kids[0].jobs.map((j) => j.id)).toEqual(['am', 'set', 'tidy'])
  })

  it('a job gone by today does not move into this week as tomorrow’s', () => {
    const routines = [
      routine({ id: 'am', name: 'Feed Jax AM Meal', assigned_to: 'ella', time_of_day: '07:00:00' }),
      routine({ name: 'Tidy together', assigned_to: 'ella', recurrence_pattern: { type: 'weekly', days: ['sat'] } }),
    ]
    const now = new Date(2026, 11, 2, 9, 0)
    expect(wallJobs({ routines, kids, date: now, now }).week.map((w) => w.titles)).toEqual([['Tidy together']])
  })

  it('this week: the jobs on other days, under their day, each once', () => {
    const m = wallJobs({
      routines: [
        routine({ name: 'Tidy together', assigned_to_all: ['ella', 'kaleb'], recurrence_pattern: { type: 'weekly', days: ['sat'] } }),
        routine({ name: 'Kids put clothes away', assigned_to_all: ['ella', 'kaleb'], recurrence_pattern: { type: 'weekly', days: ['sun'] } }),
        routine({ name: 'Kids clean out book bags', assigned_to_all: ['ella', 'kaleb'], recurrence_pattern: { type: 'weekly', days: ['sun', 'wed'] } }),
        routine({ name: 'Feed Jax', assigned_to: 'ella' }),
      ],
      kids, date,
    })
    expect(m.week).toEqual([
      { day: 'Saturday', picture: 'broom', titles: ['Tidy together'] },
      { day: 'Sunday', picture: 'clothes', titles: ['Kids put clothes away'] },
    ])
  })
})

describe('dueJobs: the job whose time has come', () => {
  const job = (id: string, time: string | null, title = id): WallJob => {
    const minutes = time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : null
    return { id, parentId: null, title, picture: 'jax', kidIds: ['kaleb'], time, when: time ?? 'Anytime', minutes }
  }
  const at = (h: number, m: number) => new Date(2026, 11, 2, h, m)

  it('is due for half an hour from its time', () => {
    expect(dueJobs([job('a', '18:00')], at(18, 10), []).map((j) => j.id)).toEqual(['a'])
    expect(dueJobs([job('a', '18:00')], at(17, 59), [])).toEqual([])
    expect(dueJobs([job('a', '18:00')], at(18, 31), [])).toEqual([])
  })

  it('steps aside for the next timed thing', () => {
    expect(dueJobs([job('a', '18:00')], at(18, 10), [at(18, 5).getTime()])).toEqual([])
    expect(dueJobs([job('a', '18:00')], at(18, 10), [at(17, 0).getTime(), at(18, 20).getTime()]).map((j) => j.id)).toEqual(['a'])
  })

  it('never leads without a time; two at once come earliest, then by title', () => {
    const due = dueJobs([job('z', '19:30', 'Kids put clothes away'), job('n', null), job('y', '19:30', 'Backpack by the door'), job('x', '19:20', 'Plate')], at(19, 35), [])
    expect(due.map((j) => j.id)).toEqual(['x', 'y', 'z'])
  })
})
