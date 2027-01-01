import { beforeEach, describe, expect, it } from 'vitest'
import { emptySetup, firstGap, leaveForCalendar, openRequest, partStates, peopleFor, setupFromRow, takeCalendarReturn } from './personalSetup'

const none = { calendar: false, notes: false, prepared: false }
describe('personalSetup', () => {
  beforeEach(() => sessionStorage.clear())
  it('finds each gap in turn, and "not now" is not asked again', () => {
    const s = emptySetup()
    expect(partStates(s, none)).toEqual({ about: 'missing', calendar: 'missing', today: 'missing', prep: 'missing' })
    const next = { ...s, about: { work: 'On call every fourth week' }, steps: { about: 'done' as const, calendar: 'later' as const } }
    expect(partStates(next, none)).toMatchObject({ about: 'filled', calendar: 'later' })
    expect(firstGap(partStates(next, none))).toBe('today')
  })
  it('goes by what is really there: a calendar that came off is missing again', () => {
    expect(partStates({ ...emptySetup(), steps: { calendar: 'done' } }, none).calendar).toBe('missing')
    expect(partStates(emptySetup(), { calendar: true, notes: true, prepared: true })).toEqual({ about: 'filled', calendar: 'filled', today: 'missing', prep: 'filled' })
  })
  it('a name or a tone alone does not count as knowing someone', () => {
    expect(partStates({ ...emptySetup(), about: { callMe: 'Sam', tone: 'short' } }, none).about).toBe('missing')
  })
  it('keeps tasks nobody has taken in "mine"', () => {
    expect(peopleFor('mine', 'm1')).toEqual(['m1', 'unassigned'])
    expect(peopleFor('everyone', 'm1')).toEqual([])
  })
  it('shows a request until it is finished or waved away, and again when asked again', () => {
    const ask = { forUser: 'b', askedBy: 'a', askedAt: '2027-01-02T10:00:00Z', doneAt: null }
    expect(openRequest([ask], 'b', emptySetup())).toBe(ask)
    expect(openRequest([ask], 'a', emptySetup())).toBeNull()
    expect(openRequest([{ ...ask, doneAt: '2027-01-02T11:00:00Z' }], 'b', emptySetup())).toBeNull()
    const hidden = { ...emptySetup(), asksHiddenAt: '2027-01-02T12:00:00Z' }
    expect(openRequest([ask], 'b', hidden)).toBeNull()
    expect(openRequest([{ ...ask, askedAt: '2027-01-09T10:00:00Z' }], 'b', hidden)).not.toBeNull()
  })
  it('comes back from Google once', () => {
    expect(takeCalendarReturn()).toBeNull()
    leaveForCalendar()
    expect(takeCalendarReturn()).toBe('/setup/you?part=calendar')
    expect(takeCalendarReturn()).toBeNull()
  })
  it('reads a damaged row as empty', () => {
    expect(setupFromRow({ about: { work: 3 }, steps: { about: 'x' }, today_view: 'other', prep_on: 'yes' })).toEqual(emptySetup())
  })
})
