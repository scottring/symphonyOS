import { describe, expect, it } from 'vitest'
import { TOWN, placeLabel } from './places'
import { hotPlaces, onKitchenWall, townNotes, townWhen, type TownTask } from './townNotes'

const now = new Date(2026, 11, 16, 9)
const t = (id: string, place: string | null, day?: number, more: Partial<TownTask> = {}): TownTask => ({ id, title: id, place, scheduledFor: day == null ? null : new Date(2026, 11, day, 12), ...more })

describe('the town', () => {
  it('has 42 rooms, each named once and in the shape the database takes', () => {
    const ids = TOWN.flatMap((b) => b.rooms.map((r) => r.id))
    expect(new Set(ids).size).toBe(42)
    expect(ids).toHaveLength(42)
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
    expect(hotPlaces(notes)).toEqual(['Kitchen', 'Shops'])
    expect(placeLabel('bills')).toBe('Administrative, Bills')
  })
  it('never puts health, money or legal things on the kitchen wall, whenever they are due', () => {
    const shown = townNotes([
      t('checkup', 'appt', 16), t('forms', 'med', 18), t('counselor', 'appt'), t('budget', 'bills', 16), t('wills', 'law'),
      t('boots', 'wear', 18), t('someday-shopping', 'wear'), t('kettle', 'kitchen', 16), t('gate', 'yard'),
    ], now).filter(onKitchenWall)
    expect(shown.map((n) => n.id)).toEqual(['kettle', 'boots', 'gate'])
  })
})
