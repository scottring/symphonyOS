import { describe, expect, it } from 'vitest'
import { isSchoolRoutine, noSchoolReason, schoolRoutinesOff, withoutClosedDaySpecials } from './noSchool'
import type { CalendarEvent } from '@/hooks/useGoogleCalendar'

const tue = new Date(2026, 10, 3, 9, 0)
// As the calendar function sends all-day entries: noon UTC, exclusive end.
const allDay = (title: string, start: string, end?: string): CalendarEvent => ({ id: title, title, start_time: `${start}T12:00:00.000Z`, end_time: end ? `${end}T12:00:00.000Z` : undefined, all_day: true })

describe('noSchoolReason', () => {
  it('an all-day "No school" entry on the day makes it a no-school day', () => {
    expect(noSchoolReason([allDay('No school — Election Day', '2026-11-03', '2026-11-04')], tue)).toBe('No school — Election Day')
    expect(noSchoolReason([allDay('Schools closed (snow)', '2026-11-03')], tue)).toBe('Schools closed (snow)')
    expect(noSchoolReason([allDay('Teacher professional development day', '2026-11-03')], tue)).not.toBeNull()
  })

  it('covers every day of a multi-day break, and not the day it ends', () => {
    const ev = allDay('Thanksgiving break - no school', '2026-11-25', '2026-11-28')
    expect(noSchoolReason([ev], new Date(2026, 10, 25))).not.toBeNull()
    expect(noSchoolReason([ev], new Date(2026, 10, 27))).not.toBeNull()
    expect(noSchoolReason([ev], new Date(2026, 10, 28))).toBeNull()
  })

  it('requires an explicit full-day school break', () => {
    for (const title of ['School Winter Break', 'School spring break', 'School vacation']) {
      expect(noSchoolReason([allDay(title, '2026-11-03')], tue)).toBe(title)
    }
    for (const title of ['Winter Break', 'School Winter Break Camp', 'School early dismissal', 'End of School Winter Break']) {
      expect(noSchoolReason([allDay(title, '2026-11-03')], tue)).toBeNull()
    }
  })

  it('a holiday by name alone, another day, or a timed entry is not enough', () => {
    expect(noSchoolReason([allDay('Election Day', '2026-11-03')], tue)).toBeNull()
    expect(noSchoolReason([allDay('No school', '2026-11-04')], tue)).toBeNull()
    expect(noSchoolReason([{ id: 'x', title: 'No school assembly', start_time: '2026-11-03T14:00:00', end_time: '2026-11-03T15:00:00', all_day: false }], tue)).toBeNull()
  })
})

describe('school routines', () => {
  it('names for school, not after-school or homeschool', () => {
    expect(isSchoolRoutine({ name: 'Out the door, walk to school' })).toBe(true)
    expect(isSchoolRoutine({ name: 'School pickup' })).toBe(true)
    expect(isSchoolRoutine({ name: 'Home from school' })).toBe(true)
    expect(isSchoolRoutine({ name: 'After-school snack' })).toBe(false)
    expect(isSchoolRoutine({ name: 'Pick up from FFG and walk home' })).toBe(true)
    expect(isSchoolRoutine({ name: 'FFG pickup' })).toBe(true)
    expect(isSchoolRoutine({ name: 'Pay FFG tuition' })).toBe(false)
    expect(isSchoolRoutine({ name: 'Walk home' })).toBe(false)
    expect(isSchoolRoutine({ name: 'Pick up at Motzi' })).toBe(false)
  })

  it('a school checklist goes with all its steps', () => {
    const rs = [
      { id: 'm', name: 'School morning', parent_routine_id: null },
      { id: 'm1', name: 'Breakfast on the table', parent_routine_id: 'm' },
      { id: 'w', name: 'Water the plants', parent_routine_id: null },
    ]
    expect(schoolRoutinesOff(rs).map((r) => r.id)).toEqual(['m', 'm1'])
  })
})

import { pickupConflict } from './noSchool'

it('flags only the school leg of a break-day task and respects the date override', () => {
  const events = [allDay('School Winter Break', '2026-12-23', '2027-01-04')]
  const task = { title: 'Pick up kids at school → ice skating by 4:30', when: new Date(2026, 11, 29, 15, 30) }
  expect(pickupConflict(events, task, false)).toBe(true)
  expect(pickupConflict(events, task, true)).toBe(false)
  expect(pickupConflict(events, { ...task, when: new Date(2027, 0, 4) }, false)).toBe(false)
  expect(pickupConflict(events, { ...task, title: 'FFG pickup' }, false)).toBe(true)
  for (const title of ['Skating', 'Pick up kids from school camp', 'Pick up school supplies', 'Walk home']) {
    expect(pickupConflict(events, { ...task, title }, false)).toBe(false)
  }
})

describe('withoutClosedDaySpecials', () => {
  it('drops specials inside the break and keeps the first day back', () => {
    const brk = allDay('School Winter Break', '2026-12-23', '2027-01-04')
    const tueBefore = allDay('Specials — Ella: Library · Kaleb: Art', '2026-12-22', '2026-12-23')
    const thuOff = allDay('Specials — Ella: PE · Kaleb: Music', '2026-12-31', '2027-01-01')
    const monBack = allDay('Specials — Ella: Visual Art · Kaleb: PE', '2027-01-04', '2027-01-05')
    expect(withoutClosedDaySpecials([brk, tueBefore, thuOff, monBack])).toEqual([brk, tueBefore, monBack])
  })
})
