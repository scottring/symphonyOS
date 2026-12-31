import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { PAINTED, placeLabel, setTown, townMap, whereIs } from './places'
import { hotPlaces, onKitchenWall, townNotes, townWhen, type TownTask } from './townNotes'

const now = new Date(2026, 11, 16, 9)
const t = (id: string, place: string | null, day?: number, more: Partial<TownTask> = {}): TownTask => ({ id, title: id, place, scheduledFor: day == null ? null : new Date(2026, 11, day, 12), ...more })

describe('the town', () => {
  it('resolves a whole Campus building without bypassing wall exclusions', () => {
    expect(placeLabel('shops')).toBe('Shops and restaurants')
    expect(placeLabel('school')).toBe('School, Classrooms')
    const notes = townNotes([t('work', 'stacks', 16), t('travel', 'station', 16)], now)
    expect(notes).toHaveLength(2)
    expect(notes.filter(onKitchenWall).map(n => n.id)).toEqual(['travel'])
  })

  it('gives Creative its four rooms, with Music moved from Outdoors', () => {
    expect(PAINTED.find((b) => b.id === 'creative')?.rooms.map((r) => r.name)).toEqual(['Music', 'Reading', 'Writing', 'Making'])
    expect(placeLabel('music')).toBe('Creative, Music')
    expect(PAINTED.find((b) => b.id === 'park')?.rooms.map((r) => r.id)).toEqual(['out', 'rink'])
  })
  it('has the same rooms, names and boxes as the app', () => {
    const swift = readFileSync('apple/SymphonyOS/SymphonyOS/Town/Core/TownPlaces.swift', 'utf8')
    const theirs = [...swift.matchAll(/\("(\w+)", "([^"]+)", (\[[^\]]+\]), (\[[^\]]+\])\)/g)].map((m) => [m[1], m[2], JSON.parse(m[3]), JSON.parse(m[4])])
    // The Creative building (2026-12-31) isn't in the iPhone app yet: Music is still Outdoors there.
    const web = PAINTED.filter((b) => b.id !== 'creative').flatMap((b) => b.rooms.map((r) => [r.id, r.name, [...r.light], [...r.inside]]))
    expect(web).toEqual(theirs.filter(([id]) => id !== 'music'))
    expect(theirs).toHaveLength(47)
  })
  it('has 50 rooms, each named once and in the shape the database takes', () => {
    const ids = PAINTED.flatMap((b) => b.rooms.map((r) => r.id))
    expect(new Set(ids).size).toBe(50)
    expect(ids).toHaveLength(50)
    expect(ids.filter((id) => !/^[a-z]{2,12}$/.test(id))).toEqual([])
  })
  it('lights a room for today and this week, not for later or an old slip today', () => {
    expect(townWhen(t('a', 'kitchen', 16), now)).toBe('today')
    expect(townWhen(t('a', 'kitchen', 10), now)).toBe('today')
    expect(townWhen(t('a', 'kitchen', 3), now)).toBe('week')
    expect(townWhen(t('a', 'kitchen', 23), now)).toBe('week')
    expect(townWhen(t('a', 'kitchen', 24), now)).toBe('later')
    expect(townWhen(t('a', 'kitchen', undefined, { bucket: 'week', weekStart: '2026-12-13' }), now)).toBe('week')
    expect(townWhen(t('a', 'kitchen', undefined, { bucket: 'week', weekStart: '2026-12-06' }), now)).toBe('none')
  })
  it('counts the week from the household\'s own first day, and an undated week row as this week', () => {
    const on = (weekStart: string | null) => townWhen({ bucket: 'week', weekStart }, now, 6)
    expect(on('2026-12-12')).toBe('week')
    expect(on('2026-12-05')).toBe('none')
    expect(on('2026-12-19')).toBe('none')
    expect(on(null)).toBe('week')
  })
  it('keeps only things with a room, soonest first, and names the places once', () => {
    const notes = townNotes([t('far', 'yard', 30), t('lost', 'nowhere', 16), t('none', null, 16), t('boots', 'wear', 18), t('kettle', 'kitchen', 16), t('late', 'kitchen', 15)], now)
    expect(notes.map((n) => n.id)).toEqual(['kettle', 'late', 'boots', 'far'])
    expect(hotPlaces(notes)).toEqual(['Kitchen', 'Shops and restaurants'])
    expect(placeLabel('bills')).toBe('Administrative, Bills')
  })
  it('never puts health, money or legal things on the kitchen wall, whenever they are due', () => {
    const shown = townNotes([
      t('checkup', 'appt', 16), t('forms', 'med', 18), t('counselor', 'appt'), t('budget', 'bills', 16), t('wills', 'law'),
      t('boots', 'wear', 18), t('someday-shopping', 'wear'), t('kettle', 'kitchen', 16), t('gate', 'yard'),
      t('a present', 'gifts', 16), t('supper out', 'eat', 18), t('call Gran', 'fam', 16),
    ], now).filter(onKitchenWall)
    expect(shown.map((n) => n.id)).toEqual(['kettle', 'call Gran', 'boots', 'supper out', 'gate'])
  })
})

describe('a town somebody has changed', () => {
  afterEach(() => setTown(townMap()))
  it('uses their names, theirs over the family\'s, and drops what is off', () => {
    setTown(townMap({ buildings: { shops: { off: true } }, rooms: { kroom: { name: 'Liam’s room' }, yard: { off: true } } }, { rooms: { kroom: { name: ' The boy’s room ' }, tv: { name: '  ' } } }))
    expect(placeLabel('kroom')).toBe('The boy’s room')
    expect(placeLabel('tv')).toBe('TV room')
    expect(whereIs('yard')).toBeNull()
    expect(whereIs('food')).toBeNull()
    expect(townNotes([t('gate', 'yard', 16), t('kettle', 'kitchen', 16)], now).map((n) => n.id)).toEqual(['kettle'])
  })
  it('keeps a renamed building off the kitchen wall until the family says it may show', () => {
    const shown = (...c: Parameters<typeof townMap>) => { setTown(townMap(...c)); return townNotes([t('a', 'wear', 16), t('b', 'bills', 16), t('c', 'kitchen', 16)], now).filter(onKitchenWall).map((n) => n.id) }
    expect(shown()).toEqual(['a', 'c'])
    expect(shown({ buildings: { shops: { name: 'Therapy' }, home: { name: 'The flat' } } })).toEqual(['c'])
    expect(shown({ buildings: { shops: { name: 'Market', offWall: false }, bank: { offWall: false } } })).toEqual(['a', 'b', 'c'])
    expect(shown({ buildings: { home: { offWall: true } } })).toEqual(['a'])
  })
  it('never comes up empty, or breaks on a choice it does not understand', () => {
    expect(townMap({ buildings: Object.fromEntries(PAINTED.map((b) => [b.id, { off: true }])) }).buildings).toHaveLength(PAINTED.length)
    expect(townMap({ buildings: { home: 'x' as never }, rooms: null as never }, null).buildings).toHaveLength(PAINTED.length)
  })
})
