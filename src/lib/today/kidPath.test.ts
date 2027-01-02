import { describe, expect, it } from 'vitest'
import type { KidDay } from '@/lib/kids/kidDay'
import type { KidDeal } from '@/lib/kids/kidDeals'
import { kidPath } from './kidPath'
import type { KidLane } from './magicTimeline'

const YMD = '2027-01-09', at = (h: number) => new Date(2027, 0, 9, h)
const b = (id: string, start: string, what: string, goal: string, earns = true) => ({ id, start, what, goal, earns })
const plan = (over: Partial<KidDay> = {}): KidDay => ({
  day: YMD, earnsFor: YMD, tomorrow: '', marks: { build: 20, read: 10, out: 0 },
  blocks: [b('build', '09:00', 'Build', 'I put it away.'), b('read', '10:00', 'Reading', 'I read.'), b('out', '11:00', 'Outside', 'I come in.'), b('trip', '12:00', 'Drive', '', false), b('lunch', '12:30', 'Lunch', 'I clear my place.'), b('tidy', '14:00', 'Tidy', 'I do my part.'), b('tv', '17:00', 'Screens, minutes I have left', 'I turn it off.', false)], ...over,
})
const lane = (p = plan(), deals: KidDeal[] = [], near: KidDay[] = []): KidLane => ({ kid: { id: 'liam', name: 'Liam', room: '', plan: p, deals, near }, plan: p, cards: [] })
const deal = (over: Partial<KidDeal> = {}) => ({ id: 'd', day: YMD, title: 'In my bed all night', promises: ['I stay in bed.'], alwaysOk: '', worth: 40, earnsFor: YMD, agreed: true, outcome: null, wordsAt: '', ...over }) as KidDeal

describe('a child’s path to screen time', () => {
  it('says what was earned when and why, what is next, and when it is used', () => {
    const p = kidPath(lane(), at(13), YMD)
    expect(p.stops.map((s) => [s.at, s.state, s.total])).toEqual([['09:00', 'earned', 20], ['10:00', 'earned', 30], ['11:00', 'fresh', 30], ['12:30', 'wait', 30], ['14:00', 'next', 30], ['17:00', 'use', 30]])
    expect(p.stops[0].why).toBe('You did it on your own')
    expect(p.stops[4].why).toBe('I do my part.')
    expect(p.says).toBe('Next: Tidy at 2:00, up to 20 minutes. Use them at 5:00.')
    expect([p.minutes, p.could]).toEqual([30, 70])
  })
  it('shows what a bigger part is worth, and its prize until a hard hour', () => {
    const big = plan({ blocks: [{ ...b('lunch', '12:30', 'Lunch', 'I clear my place.'), worth: 40, prize: 'I pick the music.' }, { ...b('tidy', '14:00', 'Tidy', 'I do my part.'), worth: 60, prize: 'I pick dessert music.' }], marks: { lunch: 20, tidy: 0 } })
    const p = kidPath(lane(big), at(15), YMD)
    expect(p.stops[0]).toMatchObject({ worth: 40, got: 20, why: 'You did it with a little help', prize: 'I pick the music.' })
    expect(p.stops[1]).toMatchObject({ worth: 60, state: 'fresh' })
    expect(p.stops[1]).not.toHaveProperty('prize')
    expect(kidPath(lane({ ...big, marks: {} }), at(8), YMD).could).toBe(100)
  })
  it('counts what was saved before, and never promises more than a day’s most', () => {
    const before = plan({ day: '2027-01-08', earnsFor: YMD, marks: { build: 20, read: 20, lunch: 20, tidy: 20 } })
    const p = kidPath(lane(plan(), [deal()], [before]), at(8), YMD)
    expect(p.stops[0]).toMatchObject({ id: 'before', got: 80 })
    expect([p.minutes, p.could]).toEqual([110, 120])
    expect(p.stops.at(-1)).toMatchObject({ what: 'In my bed all night', worth: 40, why: 'I stay in bed.' })
  })
  it('leaves out of today what a deal earns for another day', () => {
    expect(kidPath(lane(plan(), [deal({ earnsFor: '2027-01-10' })]), at(13), YMD).could).toBe(70)
  })
  it('says so when the minutes are for tomorrow, and offers none today', () => {
    const p = kidPath(lane(plan({ earnsFor: '2027-01-10' })), at(13), YMD)
    expect(p.says).toContain('for tomorrow')
    expect(p.stops.at(-1)).toMatchObject({ state: 'use', total: 0 })
  })
})
