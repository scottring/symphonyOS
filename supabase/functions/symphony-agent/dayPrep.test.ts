import { describe, expect, it } from 'vitest'
import { aboutBlock, aboutLines, readPersonalSetup } from '../_shared/aboutPerson.ts'
import { prepDate, prepFacts, prepFromReply, prepRequest } from './dayPrep.ts'

const ev = (title: string, start_time: string, end_time: string, all_day = false) => ({ id: title, title, start_time, end_time, all_day })
describe('day_prep', () => {
  it('keeps the day’s own events, in household time', () => {
    const f = prepFacts({ date: '2027-01-05', today: '2027-01-05', about: '', tasks: [], events: [
      ev('Clinic', '2027-01-05T14:00:00Z', '2027-01-05T17:00:00Z'),
      ev('On call', '2027-01-04T00:00:00Z', '2027-01-07T00:00:00Z', true),
      ev('Yesterday only', '2027-01-04T00:00:00Z', '2027-01-05T00:00:00Z', true),
      ev('Late tonight', '2027-01-06T02:00:00Z', '2027-01-06T03:00:00Z'),
    ] })
    expect(f.calendar.map((e) => [e.title, e.from])).toEqual([['Clinic', '09:00'], ['On call', null], ['Late tonight', '21:00']])
  })
  it('only today or tomorrow', () => {
    expect(prepDate('2027-01-01', '2026-12-31')).toBe('2027-01-01')
    expect(prepDate('2027-01-02', '2026-12-31')).toBeNull()
    expect(prepDate('2026-12-30', '2026-12-31')).toBeNull()
    expect(prepDate(7, '2026-12-31')).toBeNull()
  })
  it('says itself what it could not read, and refuses an empty or cut-off reply', () => {
    const reply = (input: unknown, stop_reason = 'tool_use') => ({ stop_reason, content: [{ type: 'tool_use', name: 'show_prep', input }] })
    expect(prepFromReply(reply({ day: 'Keep it light.', heads_up: [], if_room: ['a', 'b', 'c'] }), ['No calendar.'])).toEqual({
      day: 'Keep it light.', sections: [{ name: 'If there’s room', lines: ['a', 'b'] }, { name: 'Couldn’t check', lines: ['No calendar.'] }] })
    expect(prepFromReply(reply({ day: '' }), [])).toBeNull()
    expect(prepFromReply(reply({ day: 'x' }, 'max_tokens'), [])).toBeNull()
  })
  it('puts their own words in the request', () => {
    const about = aboutLines({ work: 'On call\nevery fourth week', tone: 'short', other: 'no' })
    expect(about).toBe('- Their work week: On call every fourth week\n- How to talk to them: Short and plain. The answer first.')
    expect(JSON.stringify(prepRequest({ date: '2027-01-05', today: '2027-01-05', about, events: [], tasks: [] }, 'm'))).toContain('every fourth week')
    expect(aboutBlock('')).toBe('')
  })
  it('a failed read is no answers and no prep', async () => {
    const db = { from: () => { throw new Error('down') } }
    expect(await readPersonalSetup(db, 'u')).toEqual({ about: '', prepOn: false })
  })
})
