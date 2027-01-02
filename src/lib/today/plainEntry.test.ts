import { describe, expect, it } from 'vitest'
import type { ChangeOp } from '@/lib/canvas/changeCard'
import { readPlain, type PlainDay, type PlainThing } from './plainEntry'

const YMD = '2027-03-06'
const at = (h: number, m = 0) => new Date(2027, 2, 6, h, m)
const SAM = { id: 'm-sam', name: 'Sam Rivers' }, ALEX = { id: 'm-alex', name: 'Alex' }, AVA = { id: 'm-ava', name: 'Ava' }

const reading: PlainThing = { kind: 'routine', id: 'r-read', title: 'Reading', start: at(10), end: at(10, 30) }
const kite: PlainThing = { kind: 'event', id: 'g-kite', title: 'Kite practice (club)', start: at(21), end: at(22), calendarId: 'cal-1' }
const taxes: PlainThing = { kind: 'task', id: 't-tax', title: 'Sort the tax papers', start: at(14), end: at(15), seen: '2027-03-01T10:00:00.000Z' }
const dinner: PlainThing = { kind: 'routine', id: 'r-dinner', title: 'Dinner', start: at(18), end: at(18, 45) }

function day(over: Partial<PlainDay> = {}): PlainDay {
  return { ymd: YMD, things: [reading, kite, taxes, dinner], ops: [], everyone: [SAM, ALEX, AVA], kidPlan: false, ...over }
}
const one = (text: string, d = day()) => { const r = readPlain(text, d); return r ? r.ops.at(-1)! : null }

describe('readPlain: something new', () => {
  it('reads a name and a span of time', () => {
    const r = readPlain('Park walk 8am-930am', day())!
    expect(r.ops).toEqual([expect.objectContaining({ op: 'add', title: 'Park walk', date: YMD, time: '08:00', minutes: 90 })])
    expect(r.say).toBe('Added “Park walk” at 8:00 AM, until 9:30 AM.')
  })

  it('reads the ways a time is typed', () => {
    expect(one('Guitar at 3 for an hour')).toMatchObject({ title: 'Guitar', time: '15:00', minutes: 60 })
    expect(one('Jog from 7 to 8')).toMatchObject({ title: 'Jog', time: '07:00', minutes: 60 })
    expect(one('Haircut 11-1pm')).toMatchObject({ time: '11:00', minutes: 120 })
    expect(one('Swim 8 - 9:30am')).toMatchObject({ time: '08:00', minutes: 90 })
    expect(one('Call the plumber 14:30')).toMatchObject({ title: 'Call the plumber', time: '14:30' })
    expect(one('Lunch out noon')).toMatchObject({ time: '12:00' })
    expect(one('Movie at 8')).toMatchObject({ time: '20:00' })
    expect(one('Pancakes at 8')).toMatchObject({ time: '08:00' })
  })

  it('takes a bare hour that has already gone by as the evening', () => {
    expect(one('Stretch at 9', day({ now: at(14) }))).toMatchObject({ time: '21:00' })
    expect(one('Stretch at 9', day({ now: at(6) }))).toMatchObject({ time: '09:00' })
  })

  it('hangs a short name with no time over the day', () => {
    const r = readPlain('Food shopping', day())!
    expect(r.ops[0]).toMatchObject({ op: 'add', title: 'Food shopping', date: YMD })
    expect(r.ops[0].time).toBeUndefined()
    expect(r.say).toBe('Added “Food shopping” for any time today.')
    expect(one('add milk')).toMatchObject({ title: 'Milk' })
  })

  it('puts what the household does together on everyone', () => {
    const op = one('Family walk 8am-930am')!
    expect(op).toMatchObject({ assignees: ['m-sam', 'm-alex', 'm-ava'], context: 'family' })
    expect(readPlain('Dinner with Jo/Kim and Lee/Pat tonight 6pm', day({ things: [] }))!.say).toBe('Added “Dinner with Jo/Kim and Lee/Pat” at 6:00 PM, for everyone.')
    expect(one('Food shopping')!.assignees).toBeUndefined()
  })

  it('keeps what was already on the draft', () => {
    const first = readPlain('Food shopping', day())!
    const second = readPlain('Park walk 9am', day({ ops: first.ops }))!
    expect(second.ops.map((o) => o.title)).toEqual(['Food shopping', 'Park walk'])
  })
})

describe('readPlain: a new time', () => {
  it('moves a routine for this day only, past a slip of the finger', () => {
    const r = readPlain('move reaeding from 10am to 6pm', day())!
    expect(r.ops).toEqual([expect.objectContaining({ op: 'routine_move', routineId: 'r-read', date: YMD, toDate: YMD, time: '18:00' })])
    expect(r.say).toBe('“Reading” is at 6:00 PM now, moved from 10:00 AM.')
  })

  it('moves an appointment with the times it was read at', () => {
    expect(one('push kite practice to 8pm')).toMatchObject({ op: 'event_move', eventId: 'g-kite', calendarId: 'cal-1', time: '20:00', seen: at(21).toISOString(), seenEnd: at(22).toISOString() })
  })

  it('moves a to-do, and takes a bare hour as the one nearest where it is', () => {
    expect(one('move sort the tax papers to 4')).toMatchObject({ op: 'place', taskId: 't-tax', time: '16:00', seen: '2027-03-01T10:00:00.000Z' })
    expect(one('push dinner to 7')).toMatchObject({ op: 'routine_move', routineId: 'r-dinner', time: '19:00' })
    expect(one('Dinner at 7')).toMatchObject({ op: 'routine_move', time: '19:00' })
  })

  it('pushes something back or up by a length', () => {
    expect(one('push dinner back half an hour')).toMatchObject({ routineId: 'r-dinner', time: '18:30' })
    expect(one('move reading up 30 minutes')).toMatchObject({ routineId: 'r-read', time: '09:30' })
  })

  it('changes the draft’s own new thing instead of adding a second', () => {
    const first = readPlain('Park walk 9am', day())!
    const r = readPlain('move park walk to 10am', day({ ops: first.ops }))!
    expect(r.ops).toHaveLength(1)
    expect(r.ops[0]).toMatchObject({ op: 'add', title: 'Park walk', time: '10:00' })
  })

  it('replaces an earlier move of the same thing', () => {
    const first = readPlain('push dinner to 7', day())!
    expect(readPlain('push dinner to 7:30', day({ ops: first.ops }))!.ops).toEqual([expect.objectContaining({ routineId: 'r-dinner', time: '19:30' })])
  })
})

describe('readPlain: not happening', () => {
  it('takes an appointment off, and skips a routine', () => {
    const r = readPlain('Kite practice is not happening tonight', day())!
    expect(r.ops).toEqual([expect.objectContaining({ op: 'event_cancel', eventId: 'g-kite', calendarId: 'cal-1', seen: at(21).toISOString() })])
    expect(r.say).toBe('“Kite practice (club)” comes off your calendar when you keep this.')
    expect(one('Kite practice (club) at 9 PM is not happening tonight')).toMatchObject({ op: 'event_cancel' })
    expect(one('reading isn’t happening today')).toMatchObject({ op: 'routine_skip', routineId: 'r-read', date: YMD })
    expect(one('skip reading')).toMatchObject({ op: 'routine_skip' })
  })

  it('takes the draft’s own new thing back off', () => {
    const first = readPlain('Park walk 9am', day())!
    expect(readPlain('cancel park walk', day({ ops: first.ops }))).toEqual({ ops: [], say: 'Took “Park walk” back off the day.' })
  })

  it('leaves a to-do that isn’t happening to Symphony', () => {
    expect(readPlain('sort the tax papers is not happening', day())).toBeNull()
  })
})

describe('readPlain: what goes to Symphony', () => {
  it.each([
    'What does the day look like?',
    'Help me fit something in',
    'What can wait',
    'We’re running half an hour late',
    'A friend is coming over',
    'I want to take everyone skating today',
    'go ice skating',
    'go ice skating at the rink tomorrow',
    'Put skating Saturday morning at 10:30 and keep Sunday evening quiet',
    'the club ended at 230, fix the afternoon',
    'park walk this morning when everyone wakes up',
    'no screen time left; and also what are some outside games they can play',
    'Move pickup to 4:15 and give me an hour of guitar after the tax call',
    'invite Jo and Kim to dinner tonight',
    'Let’s do this one: a bike ride',
    'ok', 'yes', 'thanks', 'sounds good', 'no thanks', 'save it', 'undo', 'Haircut',
    'An hour of guitar', 'A walk 9am', 'Guitar for a bit',
    'Chapter 4',
    'Dinner 7',
    'a friend is coming over - Jo will be here from 11am-1pm',
  ])('%s', (text) => { expect(readPlain(text, day())).toBeNull() })

  it('anything that names someone in the household', () => {
    expect(readPlain('Ava dentist 3pm', day())).toBeNull()
    expect(readPlain('Alex’s recital 6pm', day())).toBeNull()
    expect(readPlain('Dentist 3pm', day())).not.toBeNull()
  })

  it('something it can’t find, or that fits two things', () => {
    expect(readPlain('move piano to 5pm', day())).toBeNull()
    const two: PlainThing = { kind: 'routine', id: 'r-read2', title: 'Reading with Ava', start: at(19), end: at(19, 30) }
    expect(readPlain('skip reading time', day({ things: [reading, two] }))).toBeNull()
    expect(one('move reading from 10am to 11am', day({ things: [reading, { ...two, title: 'Reading aloud' }] }))).toMatchObject({ routineId: 'r-read' })
  })

  it('what touches the kids on a day a kid’s hours are planned', () => {
    const planned = day({ kidPlan: true, things: [{ ...dinner, kid: true }, reading] })
    expect(readPlain('Family walk 8am-930am', planned)).toBeNull()
    expect(readPlain('push dinner to 7', planned)).toBeNull()
    expect(readPlain('Food shopping', planned)).not.toBeNull()
    expect(readPlain('push reading to 11am', planned)).not.toBeNull()
  })

  it('an all-day appointment, and a time it is already at', () => {
    const fair: PlainThing = { kind: 'event', id: 'g-fair', title: 'Book fair', allDay: true }
    expect(readPlain('move book fair to 3pm', day({ things: [fair] }))).toBeNull()
    expect(readPlain('move reading to 10am', day())).toBeNull()
  })
})

describe('readPlain: the rows it writes', () => {
  it('are ones the draft can keep', () => {
    const ops: ChangeOp[] = ['Park walk 8am-930am', 'push dinner to 7', 'skip reading'].reduce<ChangeOp[]>((acc, text) => readPlain(text, day({ ops: acc }))!.ops, [])
    expect(ops.map((o) => o.op)).toEqual(['add', 'routine_move', 'routine_skip'])
    expect(new Set(ops.map((o) => o.key)).size).toBe(3)
  })
})
