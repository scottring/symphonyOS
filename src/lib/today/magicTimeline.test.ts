import { describe, expect, it } from 'vitest'
import { buildLiveDay, type LiveDay } from './liveDay'
import type { LiveKidDay } from './liveKids'
import { kidLanes, kidMinutes, layout, partToMark, saidRain, type Placed } from './magicTimeline'
import type { ChangeOp } from '@/lib/canvas/changeCard'
import type { KidMark } from '@/lib/kids/kidDay'
import type { TimelineItem } from '@/types/timeline'

const T = '2027-01-05', at = (h: number, m = 0) => new Date(2027, 0, 5, h, m)
const part = (id: string, start: string, what: string, earns = true) => ({ id, start, what, goal: `I do ${what}.`, earns })
const plan = (marks: Record<string, KidMark> = {}) => ({ blocks: [part('a', '15:00', 'Reading'), part('s', '17:00', 'Screen time', false), part('d', '18:00', 'Dinner')], tomorrow: '', earnsFor: T, marks })
const liam = (marks?: Record<string, KidMark>): LiveKidDay => ({ id: 'k', name: 'Liam', room: 'eroom', plan: { day: T, ...plan(marks) } })
const item = (id: string, title: string, start: Date, end: Date) => ({ id, type: 'event', title, startTime: start, endTime: end, completed: false }) as unknown as TimelineItem
const dayOf = (...items: TimelineItem[]): LiveDay => buildLiveDay({ day: at(0), items, todo: [], set: null, kids: [] })
const draw = (day: LiveDay, kids: LiveKidDay[] = [], ops: ChangeOp[] = [], width = 700) => layout({ day, lanes: kidLanes(kids, ops, T), width, pictures: false })
const drafted = (blocks: ReturnType<typeof part>[]) => [{ key: 'x', op: 'kid_day', title: 'Liam’s day', kid: { kind: 'day', kidId: 'k', kidName: 'Liam', owner: 'o', day: T, planWas: plan(), plan: { ...plan(), blocks } } }] as unknown as ChangeOp[]
const find = (cards: Placed[], title: string) => cards.find((c) => c.card.title === title)!
/** No card sits on another in any lane they share. */
const clear = (cards: Placed[]) => cards.every((a) => cards.every((b) => a === b || a.lane + a.span <= b.lane || b.lane + b.span <= a.lane || a.top + a.height <= b.top || b.top + b.height <= a.top))

describe('the timeline', () => {
  it('folds only the relevant goals into the walk and releases them when the walk moves', () => {
    const kid = liam()
    kid.plan!.blocks = [
      part('out', '08:15', 'Stay together'), part('back', '09:00', 'Head home'),
      part('home', '10:00', 'Reading'), part('screen', '11:00', 'Screen time', false),
    ]
    const mia = { ...liam(), id: 'm', name: 'Mia' }
    const lanes = kidLanes([mia, kid], [], T)
    const drawWalk = (hour: number) => layout({
      day: dayOf(item('walk', 'Family walk', at(hour), at(hour + 2)), item('work', 'Client call', at(9), at(11))),
      lanes, pictures: true, width: 290, stacked: true, heights: new Map([['walk', 354]]),
    })
    const line = drawWalk(8), walk = find(line.cards, 'Family walk')
    expect(walk.parts.map((p) => [p.kidId, p.block.id, p.card.start, p.card.end])).toEqual([
      ['k', 'out', at(8, 15), at(9)], ['k', 'back', at(9), at(10)],
    ])
    expect(line.cards.flatMap((c) => c.parts).filter((p) => p.kidId === 'k')).toHaveLength(4)
    expect(find(line.cards, 'Client call').parts).toHaveLength(0)
    expect(find(line.cards, 'Client call').top).toBeGreaterThanOrEqual(walk.top + 354)
    expect(line.y(at(8, 30))).toBeGreaterThan(walk.top)
    expect(line.y(at(8, 30))).toBeLessThan(line.y(at(9)))
    const later = drawWalk(12)
    expect(find(later.cards, 'Family walk').parts).toHaveLength(0)
    expect(find(later.cards, 'Stay together').card.start).toEqual(at(8, 15))
  })

  it('uses explicit participants for an outing with a different title and keeps screen time separate', () => {
    const kid = liam({ a: 20 })
    const day = buildLiveDay({ day: at(0), items: [item('outing', 'Library trip', at(15), at(18))], todo: [], set: null, whoOf: () => [kid.id] })
    const lanes = kidLanes([kid, { ...liam(), id: 'm', name: 'Mia' }], [], T)
    const { cards } = layout({ day, lanes, stacked: true, width: 700, pictures: true })
    expect(find(cards, 'Library trip').parts.map((x) => [x.name, x.mark])).toEqual([['Liam', 20]])
    expect(find(cards, 'Reading').parts[0].name).toBe('Mia')
    expect(cards.filter((c) => c.screen).map((c) => c.screen!.minutes)).toEqual([20, 0])
  })

  it('previews added minutes once, preserves higher saved marks and respects the daily cap', () => {
    const ops = drafted(plan().blocks)
    const change = ops[0].kid!
    change.planWas!.marks = { a: 10 }
    change.plan!.marks = { a: 20, d: 10 }
    const kid = liam({ a: 10, d: 20 })
    const [preview] = kidLanes([kid], ops, T)
    expect(preview.plan.marks).toEqual({ a: 20, d: 20 })
    expect(kidMinutes(preview).minutes).toBe(40)
    expect(kidMinutes(kidLanes([kid], [], T)[0]).minutes).toBe(30)
    kid.near = [{ ...kid.plan!, day: '2027-01-04', blocks: Array.from({ length: 5 }, (_, n) => part(String(n), '17:00', 'Play')), marks: { 0: 20, 1: 20, 2: 20, 3: 20, 4: 20 } }]
    expect(kidMinutes(preview).minutes).toBe(120)
  })

  it('keeps one clock, later lower, and never draws a card over another', () => {
    const day = dayOf(item('1', 'Pills', at(7), at(7, 5)), item('2', 'A very long name for a very short thing that needs several lines', at(7, 5), at(7, 10)), item('3', 'Long meeting', at(9), at(12)), item('4', 'Call inside it', at(10), at(10, 30)), item('5', 'Also at ten', at(10), at(11)), item('6', 'Evening', at(20), at(21)))
    for (const width of [260, 320, 700, 1100]) {
      const t = draw(day, [liam()], [], width)
      expect(clear(t.cards)).toBe(true)
      expect(t.cards.every((c) => c.height >= 40 && c.top + c.height <= t.height + 1)).toBe(true)
      expect(t.times.every((x, i, all) => !i || x.top - all[i - 1].top >= 20)).toBe(true)
      expect(t.y(at(9))).toBeLessThan(t.y(at(9, 30)))
    }
    expect(find(draw(day).cards, 'Long meeting').tail).toBeGreaterThan(0)
  })
  it('draws what you do together once, across the lanes, and only at the same time', () => {
    const t = draw(dayOf(item('1', 'Dinner together', at(18), at(19)), item('2', 'Reading', at(15, 30), at(16))), [liam()])
    expect(t.cards.filter((c) => /Dinner/.test(c.card.title)).map((c) => [c.lane, c.span])).toEqual([[0, 2]])
    expect(t.cards.filter((c) => c.card.title === 'Reading').map((c) => c.lane).sort()).toEqual([0, 1])
  })
  it('draws what two kids do together once, and still keeps each one’s marks (Scott, 2027-01-01)', () => {
    const mia: LiveKidDay = { id: 'm', name: 'Mia', room: 'mroom', plan: { day: T, ...plan(), blocks: [part('x', '15:00', 'Reading'), part('y', '17:00', 'Screen time', false), { ...part('z', '18:00', 'Dinner'), goal: 'I set the table.' }] } }
    const t = draw(dayOf(item('1', 'Call', at(15), at(16))), [liam(), mia])
    const reading = t.cards.filter((c) => c.card.title === 'Reading')
    expect(reading.map((c) => [c.lane, c.span, c.parts.map((p) => p.name)])).toEqual([[1, 2, ['Liam', 'Mia']]])
    expect(reading[0].card.detail).toBe('I do Reading.')
    expect(t.cards.filter((c) => c.card.title === 'Dinner').map((c) => c.card.detail)).toEqual(['Liam: I do Dinner. Mia: I set the table.'])
    // Screen time is each kid's own, as long as they earned.
    expect(t.cards.filter((c) => c.screen).map((c) => c.lane)).toEqual([1, 2])
    for (const width of [500, 900]) expect(clear(draw(dayOf(item('1', 'Dinner', at(18), at(19)), item('2', 'Also', at(18), at(19))), [liam(), mia], [], width).cards)).toBe(true)
    expect(find(draw(dayOf(item('1', 'Dinner', at(18), at(19))), [liam(), mia]).cards, 'Dinner').span).toBe(3)
  })
  it('grows the screen time card with every minute earned', () => {
    const day = dayOf(item('1', 'Lunch', at(12), at(13)))
    const before = find(draw(day, [liam()]).cards, 'Screen time'), after = find(draw(day, [liam({ a: 20 })]).cards, 'Screen time')
    expect(before.card.detail).toBe('Opens up as minutes are earned.')
    expect(after.card.detail).toBe('5:00 to 5:20, 20 minutes earned')
    expect(after.screen).toEqual({ minutes: 20, until: '17:20' })
  })
  it('keeps an hour already marked when a new draft leaves it out', () => {
    const lane = kidLanes([liam({ a: 20 })], drafted([part('n', '16:00', 'Park')]), T)[0]
    expect(lane.plan.blocks.map((b) => b.what)).toEqual(['Reading', 'Park'])
    expect(lane.cards.map((c) => c.title)).toEqual(['Reading', 'Park'])
    expect(kidMinutes(lane).minutes).toBe(20)
  })
  it('has no lane for a kid with no day, and one for a day only drafted', () => {
    const none: LiveKidDay = { id: 'k', name: 'Liam', room: 'eroom' }
    expect(kidLanes([none], [], T)).toEqual([])
    expect(kidLanes([none], drafted([part('n', '16:00', 'Park')]), T)[0].cards.map((c) => c.title)).toEqual(['Park'])
  })
  it('offers open time only where the lane is free', () => {
    const t = draw(dayOf(item('1', 'Boxing', at(9), at(10)), item('2', 'Call', at(14), at(15))))
    expect(t.open).toHaveLength(1)
    expect(clear([...t.cards, { ...t.cards[0], top: t.open[0].top, height: t.open[0].height }].slice(1))).toBe(true)
  })
})

describe('marking', () => {
  const day = (marks = {}) => ({ day: T, ...plan(marks) })
  it('asks about the first hour begun and not marked, never one ahead or one that earns nothing', () => {
    expect(partToMark(day(), at(14), T)).toBeNull()
    expect(partToMark(day(), at(17, 30), T)?.id).toBe('a')
    expect(partToMark(day({ a: 0 }), at(17, 30), T)).toBeNull()
    expect(partToMark(day({ a: 0 }), at(17, 30), T, 'a')?.id).toBe('a')
    expect(partToMark(day({ a: 0 }), at(17, 30), T, 'd')).toBeNull()
    expect(partToMark(day(), at(23), '2027-01-04')).toBeNull()
    expect(partToMark(day({ a: 10 }), at(9), '2027-01-06')?.id).toBe('d')
  })
})

describe('rain', () => {
  it('is drawn when they say so, and stops when they say that', () => {
    expect(saidRain(['It’s going to rain at 2', 'dinner at 7'])).toBe(true)
    expect(saidRain(['It’s going to rain at 2', 'it’s not going to rain'])).toBe(false)
    expect(saidRain(['Take a rain check on lunch', 'Put the train at 5'])).toBe(false)
  })
})
