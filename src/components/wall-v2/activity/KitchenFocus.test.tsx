// December 30: the paired wall said "No more plans" with a haircut at 6:30.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { KitchenFocus } from './KitchenFocus'
import type { OverviewCalendar } from '@/lib/wall/activity/overview'

const now = new Date(2026, 11, 30, 12, 0)
const show = (calendar: OverviewCalendar, calendarDown = false) => render(
  <KitchenFocus viewer="w" held={[]} timerLabel={undefined} timers={null} now={now} plan={null} calendar={calendar} calendarDown={calendarDown}
    dinner="Baked Potato Bar" weather={null} alerts={undefined} onMore={vi.fn()} onTasks={null} onTomorrow={vi.fn()} onDinner={vi.fn()} />,
)
const haircut = { key: 'h', title: 'Old Bank Haircut (Young)', time: '6:30', end: null, sub: null, owners: [], open: 'h', past: false, now: false, at: new Date(2026, 11, 30, 18, 30).getTime() }

describe('the kitchen home and the family calendar', () => {
  it('leads with the next shared event', () => {
    show({ allDay: [{ key: 'b', title: 'School Winter Break', owners: [] }], timed: [haircut] })
    expect(screen.getAllByText(/Old Bank Haircut/).length).toBeGreaterThan(0)
    expect(screen.queryByText('No more plans')).toBeNull()
  })
  it('never calls the day clear when the calendar could not be read', () => {
    show({ allDay: [], timed: [] }, true)
    expect(screen.queryByText('No more plans')).toBeNull()
    expect(screen.queryByText('No upcoming events')).toBeNull()
    expect(screen.getByText('Can’t reach the calendar right now')).toBeTruthy()
  })
  it('still says so when the day really is clear', () => {
    show({ allDay: [], timed: [] })
    expect(screen.getByText('No upcoming events')).toBeTruthy()
  })
})
