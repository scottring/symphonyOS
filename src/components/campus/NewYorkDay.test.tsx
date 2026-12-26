import { MemoryRouter } from 'react-router-dom'
import { Travel } from './Travel'
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi, afterEach } from 'vitest'
import { DayViewButton, NewYorkDay } from './NewYorkDay'
import { dayRows, newYorkDate, preferDayView } from './newYorkRoute'
import { dayLabel, type Trip, tripKey } from './itinerary'
const date = '2026-12-26'
const museum = {
  day: dayLabel(date),
  time: '9:30 AM',
  title: 'AMNH · Museum',
  details:
    'Confirmed · Hayden Planetarium\nTickets: https://mail.google.com/mail/u/0/#all/123456789abcdef0\nLeave the hotel at 8:05 AM. Penn Station by 8:15 AM for the uptown C to 81st St.',
}
const play = {
  day: dayLabel(date),
  time: '2:00 PM',
  title: 'Tentative · Wicked',
  details: 'Gershwin Theatre',
}
const returnStop = {
  day: dayLabel(date),
  time: '1:30 PM',
  title: 'Empire State Building',
  details: 'Suggested · 20 W 34th St',
}
const trip: Trip = {
  title: 'New York',
  format: 'symphony-trip-1',
  first: date,
  last: date,
  hotel: '',
  when: '2026-12-24T12:00:00Z',
  schedule: [play, museum, returnStop],
  list: [],
}
it('orders private stops and keeps suggestions separate from confirmed bookings', () => {
  expect(dayRows(trip.schedule).map((s) => [s.time, s.status])).toEqual([
    ['8:05 AM', undefined],
    ['9:30 AM', 'Confirmed'],
    ['1:30 PM', 'Flexible'],
    ['2:00 PM', 'Tentative'],
  ])
  expect(dayRows([play])[0].tickets).toBeUndefined()
  expect(
    dayRows([{ ...museum, details: museum.details.replace('google.com', 'google.com.example.org') }])[1]
      .tickets,
  ).toBeUndefined()
})
it('recognizes a Gmail browser thread link without accepting redirects', () => {
  const url = 'https://mail.google.com/mail/u/0/#all/FMabcdefghijklmnopqrstuv'
  const ticket = (link: string) => dayRows([{ ...play, details: 'Tickets: ' + link }])[0].tickets
  expect(ticket(url)).toBe(url)
  expect(ticket(url.replace('/#', '/?next=example#'))).toBeUndefined()
})

it('keeps account-specific Gmail links for both inline and standalone ticket notes', () => {
  const url = 'https://mail.google.com/mail/u/?authuser=family%40example.com#all/123456789abcdef0'
  for (const separator of [' ', '\n']) {
    const details = 'Confirmed · Gershwin Theatre.' + separator + 'Tickets: ' + url + ' Arrive early.'
    const [row] = dayRows([{ ...play, details }])
    expect(row.tickets).toBe(url)
    expect(row.note).toContain('Arrive early.')
    expect(row.note).not.toContain('mail.google.com')
    expect(dayRows([{ ...play, details: details.replace('#all', '&next=example#all') }])[0].tickets).toBeUndefined()
  }
})

it('skips and restores flexible stops without changing the source or hiding tickets', () => {
  const original = JSON.stringify(trip)
  render(<NewYorkDay date={date} trip={trip} />)
  fireEvent.click(screen.getByText('Skip'))
  expect(screen.queryByText('Empire State Building')).toBeNull()
  expect(screen.getByText('Tickets').getAttribute('href')).toContain('123456789abcdef0')
  fireEvent.click(screen.getByText('Restore'))
  expect(screen.getByText('Empire State Building')).toBeTruthy()
  expect(JSON.stringify(trip)).toBe(original)
})
it('keeps other days and other cities out of this preview', () => {
  const { rerender } = render(<DayViewButton date="2026-12-25" trip={trip} />)
  expect(screen.queryByText('Day view')).toBeNull()
  rerender(<DayViewButton date={date} trip={{ ...trip, title: 'Berlin' }} />)
  expect(screen.queryByText('Day view')).toBeNull()
})
it('shows the park walk once and preserves separate confirmed tickets for the matinee', () => {
  const park = {
    day: dayLabel(date),
    time: '12:15 PM',
    title: 'Central Park · Strawberry Fields',
    details: 'Walk to the Imagine mosaic.',
  }
  const show = {
    ...play,
    title: 'Wicked with family',
    details:
      'Confirmed · Gershwin Theatre. Get off the downtown C at 50 St. Aim to arrive by 1:30 PM.\nTickets: https://mail.google.com/mail/u/0/#all/123456789abcdef1',
  }
  const rows = dayRows([show, park, museum, returnStop])
  expect(rows.map((r) => r.time)).toEqual(['8:05 AM', '9:30 AM', '12:15 PM', '1:30 PM', '2:00 PM'])
  expect(rows[2].route).toContain('travelmode=walking')
  expect(rows[4].status).toBe('Confirmed')
  expect(rows[4].note).toContain('50 St')
  expect(rows[4].tickets).toContain('123456789abcdef1')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('uses Eastern dates and supports an explicit day link on an unfolded screen', () => {
  expect(newYorkDate(new Date('2026-12-27T04:00:00Z'))).toBe(date)
  expect(preferDayView('', 390)).toBe(true)
  expect(preferDayView('', 1024, false)).toBe(false)
  expect(preferDayView('', 870, true)).toBe(true)
  expect(preferDayView('?view=trip', 390)).toBe(false)
  expect(preferDayView('?view=day', 1024)).toBe(true)
})

it('opens the synced day on first mobile visit and keeps the editor reachable after dismissal', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-26T12:30:00Z'))
  vi.stubGlobal('innerWidth', 390)
  const store = { load: vi.fn(async () => ({ revision: 'v1', plan: trip })), save: vi.fn() }
  render(
    <MemoryRouter initialEntries={['/travel']}>
      <Travel userId="reader" store={store} />
    </MemoryRouter>,
  )
  await screen.findByRole('dialog', { name: 'New York day view' })
  fireEvent.click(screen.getByText('List view'))
  expect(screen.getByText('Show photos')).toBeTruthy()
  fireEvent.click(screen.getByText('Full trip'))
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Prepare' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sat, Dec 26' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Day view' }))
  expect(screen.getByRole('dialog')).toBeTruthy()
  expect(store.save).not.toHaveBeenCalled()
  expect(localStorage.getItem(tripKey('reader'))).toBeTruthy()
})
