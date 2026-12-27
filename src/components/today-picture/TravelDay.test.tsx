import { fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { dayLabel, tripKey, type Trip } from '../campus/itinerary'
import { markerKey } from '../campus/tripSync'
import { CopyDay } from '../campus/CopyDay'
import { TodayTrip } from './TodayTrip'
import { TripMorning } from './TripMorning'
import { stationTarget, travelAgenda } from './returnPlan'

const load = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('../campus/tripSync', async (original) => ({
  ...await original<typeof import('../campus/tripSync')>(), accountTrips: () => ({ load }),
}))
vi.mock('./Packing', () => ({ PackingBoard: () => null }))
vi.mock('./ArrivalWeather', () => ({ ArrivalWeather: () => null }))
vi.mock('../location/PlacesAutocomplete', () => ({ PlacesAutocomplete: () => null }))
vi.mock('@/hooks/useDirections', () => ({ useDirections: () => ({}) }))

const date = '2026-12-27'
const day = dayLabel(date)
const tickets = 'https://mail.google.com/mail/u/0/#all/123456789abcdef0'
const plan: Trip = {
  format: 'symphony-trip-1', title: 'New York', first: '2026-12-24', last: date,
  when: '2026-12-26T12:00:00Z', hotel: 'Private booking', list: [],
  schedule: [
    { day, time: '3:04 PM', title: 'Amtrak 87', details: 'Private reservation' },
    { day, time: '2:30 PM – 3:04 PM', title: 'Be at New York Moynihan', details: 'Suggested buffer' },
    { day, time: '8:45 AM', title: 'Checkout', details: '' },
    { day, time: '10:00 AM', title: 'Circle Line', details: 'Pier 83\nConfirmed\nTickets: ' + tickets },
    { day: dayLabel('2026-12-26'), time: '9:00 AM', title: 'Yesterday', details: '' },
  ],
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-27T13:00:00Z'))
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
  load.mockReset().mockResolvedValue({ revision: 'remote', plan })
})
afterEach(() => {
  localStorage.removeItem(tripKey('reader'))
  localStorage.removeItem(markerKey('reader'))
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('keeps the saved target and inserts a missing train once without mutating the plan', () => {
  expect(stationTarget(plan, true)).toBe(870)
  expect(stationTarget(plan, false)).toBeUndefined()
  expect(stationTarget(null, true)).toBeUndefined()
  const rows = travelAgenda(plan, 27)
  expect(rows.map(r => r.i)).toEqual([2, 3, 1, 0])
  expect(travelAgenda({ ...plan, schedule: plan.schedule.slice(1) }, 27).map(r => r.time))
    .toEqual(rows.map(r => r.time))
  expect(plan.schedule[0].title).toBe('Amtrak 87')
})

it('shows the selected day on Today with a ticket and directions, without other days', async () => {
  render(<TodayTrip user="reader" date={date} />)
  await screen.findByText('Circle Line')
  fireEvent.click(screen.getByText('Day view'))
  const guide = within(screen.getByRole('dialog'))
  expect(guide.getByText('Tickets').getAttribute('href')).toBe(tickets)
  expect(guide.getByText('Directions').getAttribute('href')).toContain('Pier%2083')
  expect(guide.getByText('Confirmed')).toBeTruthy()
  expect(guide.queryByText('Yesterday')).toBeNull()
  fireEvent.click(guide.getByText('Today'))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('shows the saved arrival and a matching leave time with a working ticket link on Return', async () => {
  render(<MemoryRouter><TripMorning listId="list" userId="reader" /></MemoryRouter>)
  const link = await screen.findByText('Open tickets ↗')
  expect(link.getAttribute('href')).toBe(tickets)
  expect(screen.getByText('2:30 PM')).toBeTruthy()
  expect(screen.getByText('2:05 PM')).toBeTruthy()
  expect(screen.queryByText('2:44 PM')).toBeNull()
  expect(document.body.textContent).not.toContain('mail.google.com')
  expect(document.body.textContent).toMatch(/Checkout.*Circle Line.*Be at New York Moynihan.*Amtrak 87/s)
})

it('does not load private stops or ticket links on a kitchen display', async () => {
  localStorage.setItem(tripKey('reader'), JSON.stringify(plan))
  render(<MemoryRouter><TripMorning listId="list" userId="reader" wall={{ close: vi.fn(), packing: vi.fn() }} /></MemoryRouter>)
  await screen.findByText(/Live report unavailable/)
  expect(load).not.toHaveBeenCalled()
  expect(document.body.textContent).not.toContain('Circle Line')
  expect(document.querySelector('a[href*="mail.google.com"]')).toBeNull()
  expect(screen.getByText(/Open family packing/)).toBeTruthy()
})

it('keeps unsynced edits without carrying them into a different account', async () => {
  localStorage.setItem(tripKey('reader'), JSON.stringify({ ...plan, schedule: plan.schedule.slice(0, 3) }))
  localStorage.setItem(markerKey('reader'), JSON.stringify({ revision: 'remote', stamp: 'older' }))
  const view = render(<TodayTrip user="reader" date={date} />)
  await screen.findByText('Checkout')
  expect(screen.queryByText('Circle Line')).toBeNull()
  load.mockResolvedValue(null)
  view.rerender(<TodayTrip user="other" date={date} />)
  await waitFor(() => expect(load).toHaveBeenCalledWith('other'))
  expect(screen.queryByText('Checkout')).toBeNull()
})

it('lets the owner review and edit a limited copy before writing the clipboard', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  try {
    render(<CopyDay trip={plan} date={date} />)
    fireEvent.click(screen.getByText('Copy day'))
    const area = screen.getByLabelText('Text to copy') as HTMLTextAreaElement
    expect(area.value).toMatch(/Checkout.*Circle Line.*Moynihan.*Amtrak 87/s)
    expect(area.value).not.toMatch(/mail.google|Private|Yesterday|Pier 83/)
    expect(writeText).not.toHaveBeenCalled()
    fireEvent.change(area, { target: { value: 'See you there' } })
    fireEvent.click(screen.getByText('Copy text'))
    await screen.findByText(/Copied\./)
    expect(writeText).toHaveBeenCalledWith('See you there')
  } finally {
    if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard)
    else Reflect.deleteProperty(navigator, 'clipboard')
  }
})

it('surfaces the station and train after the morning stops', async () => {
  vi.setSystemTime(new Date('2026-12-27T18:00:00Z'))
  render(<TodayTrip user="reader" date={date} />)
  await screen.findByText('Be at New York Moynihan')
  expect(screen.getByText('Amtrak 87')).toBeTruthy()
  expect(screen.queryByText('Checkout')).toBeNull()
})
