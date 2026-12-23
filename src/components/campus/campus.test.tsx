import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PAINTED } from '@/lib/town/places'
import type { Task } from '@/types/task'
import { campusPlaces } from './places'
import { CampusMap } from './CampusMap'
import { Travel } from './Travel'
import { tripKey, parseTrip, writeTrip, dayLabel, keepChecks, minutes, type Trip } from './itinerary'

const t: Trip = {
  title: 'Sample',
  format: 'symphony-trip-1',
  first: '2026-12-31',
  last: '2027-01-01',
  hotel: '',
  when: '2026-11-01T10:00:00Z',
  list: [{ id: '1', title: 'Coat', done: false, group: 'Packing', details: '' }],
  schedule: [{ title: 'Train', day: dayLabel('2027-01-01'), time: '9:15 AM', details: '' }],
}
beforeEach(() => {
  localStorage.clear()
})
describe('Private travel copy', () => {
  it('imports plain data only and rejects bad dates, duplicate ids and out-of-trip stops', () => {
    const parse = (patch: object) => parseTrip(JSON.stringify({ ...t, ...patch }))
    expect(parse({ tokens: 'unexpected' })).toEqual(t)
    for (const patch of [
      { first: '2026-11-31' },
      { last: '2026-09-01' },
      { list: [...t.list, ...t.list] },
      { last: '2026-12-31' },
      { format: 'other' },
    ])
      expect(() => parse(patch)).toThrow()
    expect(minutes('12:20 AM')).toBeLessThan(minutes('1:30 AM'))
    expect(minutes('12:15 PM – 1:15 PM')).toBeGreaterThan(minutes('10:30 AM'))
  })
  it('preserves only matching checkmarks and rejects stale writes', () => {
    const done = { ...t, list: [{ ...t.list[0], done: true }] }
    expect(keepChecks(t, done)).toEqual(done)
    expect(keepChecks(t, { ...done, title: 'Other' })).toEqual(t)
    expect(keepChecks(t, { ...done, list: [{ ...done.list[0], title: 'Changed' }] })).toEqual(t)
    writeTrip(localStorage, 'a', null, done)
    expect(() => writeTrip(localStorage, 'a', null, t)).toThrow()
    expect(localStorage.getItem(tripKey('b'))).toBeNull()
    expect(parseTrip(localStorage.getItem(tripKey('a'))!).list[0].done).toBe(true)
  })
  it('reopens only this account’s copy, checking an item updates the saved version', () => {
    writeTrip(localStorage, 'one', null, t)
    const show = (id: string) => (
      <MemoryRouter>
        <Travel key={id} userId={id} />
      </MemoryRouter>
    )
    const root = render(show('two'))
    expect(screen.queryByText('Sample')).toBeNull()
    root.rerender(show('one'))
    fireEvent.click(screen.getByRole('button', { name: 'Prepare' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Coat' }))
    expect(parseTrip(localStorage.getItem(tripKey('one'))!).list[0].done).toBe(true)
    root.rerender(show('two'))
    expect(screen.queryByText('Coat')).toBeNull()
  })
  it('never overwrites unreadable storage', () => {
    localStorage.setItem(tripKey('a'), 'bad')
    render(
      <MemoryRouter>
        <Travel userId="a" />
      </MemoryRouter>,
    )
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(localStorage.getItem(tripKey('a'))).toBe('bad')
  })
})
it('counts places once, respects layers and filters other users, completed tasks and later dates', () => {
  const now = new Date(2026, 10, 20, 12)
  const task = {
    id: 'x',
    userId: 'a',
    place: 'pack',
    scheduledFor: now,
    context: 'personal',
    title: 'Backpack',
  } as Task
  const places = campusPlaces(
    PAINTED,
    [
      task,
      { ...task, id: 'y', place: 'fly' },
      { ...task, place: 'home', userId: 'b' },
      { ...task, place: 'bank', context: 'work' },
      { ...task, place: 'school', completed: true },
      { ...task, place: 'shops', scheduledFor: new Date(2026, 11, 21) },
    ],
    'a',
    new Set(['personal']),
    now,
  )
  expect(places.filter((p) => p.active).map((p) => p.id)).toEqual(['station'])
  expect(places.flatMap((p) => p.rows)).toHaveLength(3)
  render(
    <MemoryRouter>
      <CampusMap places={places} now={now} status="" />
    </MemoryRouter>,
  )
  expect(screen.getByText('One place needs you today')).toBeTruthy()
  expect(screen.getAllByRole('button', { name: /needs attention today/ })).toHaveLength(1)
})
