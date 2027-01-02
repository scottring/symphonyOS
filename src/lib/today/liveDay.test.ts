import { describe, expect, it } from 'vitest'
import type { TimelineItem } from '@/types/timeline'
import type { ChangeOp, ChangeSet } from '@/lib/canvas/changeCard'
import { addTimes, buildLiveDay, type LiveCard } from './liveDay'
import { roomCrop, roomFor } from './roomPicture'

const day = new Date(2027, 0, 5)
const at = (h: number, m = 0) => new Date(2027, 0, 5, h, m)
const item = (over: Partial<TimelineItem> & Pick<TimelineItem, 'id' | 'type' | 'title'>) => ({ startTime: null, endTime: null, completed: false, ...over }) as TimelineItem
const gym = item({ id: 'event-g1', type: 'event', title: 'Gym class', startTime: at(9), endTime: at(10, 15) })
const call = item({ id: 'event-g2', type: 'event', title: 'Tax call', startTime: at(14), endTime: at(14, 45) })
const skating = item({ id: 'event-g3', type: 'event', title: 'Skating', startTime: at(17), endTime: at(18), assignedTo: 'kid' })
const pickup = item({ id: 'routine-r1', type: 'routine', title: 'Leave for pickup', startTime: at(17, 15), assignedTo: 'kid', originalRoutine: { id: 'r1' } as TimelineItem['originalRoutine'] })
const items = [gym, call, skating, pickup]
const op = (o: Partial<ChangeOp> & Pick<ChangeOp, 'op' | 'title'>, i = 0): ChangeOp => ({ key: `k-${i}`, ...o })
const set = (...ops: ChangeOp[]): ChangeSet => ({ key: 's1', title: 'Tuesday', ops: ops.map((o, i) => ({ ...o, key: `s1-${i}` })) })
const build = (s: ChangeSet | null, more: Partial<Parameters<typeof buildLiveDay>[0]> = {}) =>
  buildLiveDay({ day, items, todo: [], set: s, whoOf: (i) => (i.assignedTo ? [i.assignedTo] : []), ...more })
const cards = (d: ReturnType<typeof buildLiveDay>) => d.rows.filter((r): r is LiveCard => r.kind === 'card')
const card = (d: ReturnType<typeof buildLiveDay>, title: string) => cards(d).find((c) => c.title === title)

describe('buildLiveDay', () => {
  it('draws the day as saved, with open stretches and both sides of a clash', () => {
    const d = build(null)
    expect(cards(d).map((c) => c.title)).toEqual(['Gym class', 'Tax call', 'Skating', 'Leave for pickup'])
    expect(d.rows.filter((r) => r.kind === 'open').map((r) => [r.start, r.end])).toEqual([[at(10, 15), at(14)], [at(14, 45), at(17)]])
    expect(card(d, 'Leave for pickup')?.tag).toBe('Overlaps Skating')
    expect(card(d, 'Skating')?.tag).toBe('Overlaps Leave for pickup')
  })

  it('moves a routine once: same card, says where from, and the clash is gone', () => {
    const d = build(set(op({ op: 'routine_move', title: 'Leave for pickup', routineId: 'r1', date: '2027-01-05', toDate: '2027-01-05', time: '16:15' })))
    expect(card(d, 'Leave for pickup')).toMatchObject({ key: 'routine-r1', start: at(16, 15), tone: 'changed', tag: 'Moved from 5:15 PM' })
    expect(card(d, 'Skating')?.tone).toBeUndefined()
    expect(d.also).toEqual([])
  })

  it('shows one card for a routine and that day’s version of it, drafted or saved', () => {
    const outing = item({ id: 'routine-r2', type: 'routine', title: 'Family outing: walk, bike ride or hike', startTime: at(8), originalRoutine: { id: 'r2' } as TimelineItem['originalRoutine'] })
    const walk = op({ op: 'add', title: 'Family walk', date: '2027-01-05', time: '08:00', minutes: 90 })
    const d = build(set(walk), { items: [outing] })
    expect(cards(d)).toHaveLength(1)
    expect(card(d, 'Family walk')).toMatchObject({ tone: 'changed', tag: 'New', standsFor: { routineId: 'r2', itemId: 'routine-r2', routine: outing.title, title: 'Family walk' } })
    expect(cards(build(set(walk), { items: [outing], said: () => 'apart' }))).toHaveLength(2)
    // By another name it can't tell, so both show until they say.
    const zoo = item({ id: 'event-z', type: 'event', title: 'Zoo trip', startTime: at(8), endTime: at(11) })
    const two = build(null, { items: [{ ...outing, assignedTo: 'kid' }, { ...zoo, assignedTo: 'kid' }] })
    expect(card(two, 'Zoo trip')?.maybe).toMatchObject({ routineId: 'r2', title: 'Zoo trip' })
    expect(cards(build(null, { items: [outing, zoo], said: () => 'same' })).map((c) => c.title)).toEqual(['Zoo trip'])
  })

  it('moves an appointment and keeps its length', () => {
    const d = build(set(op({ op: 'event_move', title: 'Tax call', eventId: 'g2', date: '2027-01-05', time: '11:00' })))
    expect(card(d, 'Tax call')).toMatchObject({ key: 'event-g2', start: at(11), end: at(11, 45), tag: 'Moved from 2:00 PM' })
  })

  it('a cancelled appointment leaves the day, and its clash goes with it', () => {
    const d = build(set(op({ op: 'event_cancel', title: 'Tax call', eventId: 'g2' })))
    expect(d.rows.some((r) => r.kind === 'card' && r.title === 'Tax call')).toBe(false)
    expect(d.also).toEqual([expect.objectContaining({ title: 'Tax call', where: 'Off the calendar' })])
  })
  it('a new thing keeps its card between drafts and says it moved', () => {
    const first = set(op({ op: 'add', title: 'Guitar', date: '2027-01-05', time: '11:00', minutes: 60 }))
    const one = build(first)
    expect(card(one, 'Guitar')).toMatchObject({ start: at(11), end: at(12), tag: 'New', room: 'music' })
    const second = { ...set(op({ op: 'add', title: 'Guitar', date: '2027-01-05', time: '12:45', minutes: 60 })), key: 's2' }
    const two = build(second, { before: addTimes(first) })
    expect(card(two, 'Guitar')).toMatchObject({ key: card(one, 'Guitar')!.key, tag: 'Moved from 11:00 AM' })
    expect(card(two, 'Guitar')?.itemId).toBeUndefined()
  })

  it('gives an untimed task a time, takes one off the day, and says where it went', () => {
    const todo = [item({ id: 'task-t1', type: 'task', title: 'Return books' }), item({ id: 'task-t2', type: 'task', title: 'Wash car' })]
    const d = build(set(
      op({ op: 'place', title: 'Return books', taskId: 't1', date: '2027-01-05', time: '12:00' }),
      op({ op: 'place', title: 'Wash car', taskId: 't2', date: '2027-01-07' }),
    ), { todo })
    expect(card(d, 'Return books')).toMatchObject({ start: at(12), tag: 'Now has a time' })
    expect(d.loose).toEqual([])
    expect(d.also.map((a) => a.title)).toEqual(['Wash car'])
  })

  it('never draws a row that waits on an answer as if it had moved', () => {
    const d = build(set(op({ op: 'event_move', title: 'Tax call', eventId: 'g2', date: '2027-01-05', time: '11:00', question: 'Does 11 work for them?' })))
    expect(card(d, 'Tax call')?.start).toEqual(at(14))
    expect(d.also).toEqual([{ key: 's1-0', title: 'Tax call', where: 'Does 11 work for them?' }])
  })

  it('says a skipped routine is skipped and closes its gap', () => {
    const d = build(set(op({ op: 'routine_skip', title: 'Leave for pickup', routineId: 'r1', date: '2027-01-05' })))
    expect(card(d, 'Leave for pickup')).toBeUndefined()
    expect(d.also[0].where).toBe('Skipped this day')
  })

  it('new lengths can clash', () => {
    const d = build(set(op({ op: 'add', title: 'Long lunch', date: '2027-01-05', time: '13:00', minutes: 90 })))
    expect(card(d, 'Tax call')?.tag).toBe('Overlaps Long lunch')
    expect(card(d, 'Long lunch')?.tone).toBe('clash')
  })
})

describe('roomFor', () => {
  it('uses the person’s own filing first, then the words', () => {
    expect(roomFor({ type: 'task', title: 'Guitar', originalTask: { place: 'shop' } })).toBe('shop')
    expect(roomFor({ type: 'event', title: 'Boxing' })).toBe('ex')
    expect(roomFor({ type: 'event', title: 'Dentist' })).toBe('appt')
    expect(roomFor({ type: 'task', title: 'Something else', context: 'work' })).toBe('paper')
  })
  it('an unknown room still has a picture', () => {
    expect(roomCrop('gone').src).toBe('/town/in-home.jpg')
  })
})
