import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TOWN, placeLabel } from './places'
import { hotPlaces, townNotes, townWhen, type TownTask } from './townNotes'

const now = new Date(2026, 11, 16, 9)
const t = (id: string, place: string | null, day?: number, more: Partial<TownTask> = {}): TownTask => ({ id, title: id, place, scheduledFor: day == null ? null : new Date(2026, 11, day, 12), ...more })

describe('the town', () => {
  it('has the same rooms, names and boxes as the app', () => {
    const swift = readFileSync('apple/SymphonyOS/SymphonyOS/Town/Core/TownPlaces.swift', 'utf8')
    const theirs = [...swift.matchAll(/\("(\w+)", "([^"]+)", (\[[^\]]+\]), (\[[^\]]+\])\)/g)].map((m) => [m[1], m[2], JSON.parse(m[3]), JSON.parse(m[4])])
    expect(TOWN.flatMap((b) => b.rooms.map((r) => [r.id, r.name, [...r.light], [...r.inside]]))).toEqual(theirs)
    expect(theirs).toHaveLength(42)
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
  it('keeps only things with a room, soonest first, and names the places once', () => {
    const notes = townNotes([t('far', 'yard', 30), t('lost', 'nowhere', 16), t('none', null, 16), t('boots', 'wear', 18), t('kettle', 'kitchen', 16), t('late', 'kitchen', 15)], now)
    expect(notes.map((n) => n.id)).toEqual(['kettle', 'late', 'boots', 'far'])
    expect(hotPlaces(notes)).toEqual(['Kitchen', 'Shops'])
    expect(placeLabel('bills')).toBe('Bank, Bills')
  })
})
