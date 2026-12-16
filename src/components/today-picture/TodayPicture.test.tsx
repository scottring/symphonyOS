import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { TimelineItem } from '@/types/timeline'
import type { FamilyMember } from '@/types/family'
import { TodayPicture, type TodayPictureProps } from './TodayPicture'

vi.mock('@/hooks/useTravelTime', () => ({ useTravelTime: (item: TimelineItem) => (item.title.startsWith('Flight') ? '18 min drive' : null) }))
vi.mock('@/hooks/useSceneryPreferences', () => ({ useSceneryPreferences: () => ({ showScenery: true, sceneryBackground: 'overlook' }) }))
vi.mock('@/components/schedule/WeatherChip', () => ({ WeatherChip: () => <span>40° Cloudy</span> }))
vi.mock('@/components/schedule/TodayListsLine', () => ({ TodayListsLine: () => <div>Lists</div> }))

const day = (h: number, m = 0) => new Date(2026, 11, 4, h, m)

function item(over: Partial<TimelineItem> & Pick<TimelineItem, 'id' | 'type' | 'title'>): TimelineItem {
  return { startTime: null, endTime: null, completed: false, ...over } as TimelineItem
}

const iris = { id: 'm-iris', name: 'Iris Kaufman', color: 'teal', initials: 'IK' } as unknown as FamilyMember
const ella = { id: 'm-ella', name: 'Ella', color: 'pink', initials: 'EL' } as unknown as FamilyMember

const grampappa = item({ id: 'event-g', type: 'event', title: 'Grampappa', startTime: day(16), endTime: day(20) })
const flight = item({ id: 'event-f', type: 'event', title: 'Flight to Boston (WN 2742)', startTime: day(17, 10), endTime: day(18, 45), assignedTo: 'm-iris' })
const breakfast = item({ id: 'routine-jax', type: 'routine', title: 'Jax’s breakfast', startTime: day(7), assignedTo: 'm-ella' })
const homework = item({ id: 'task-hw', type: 'task', title: 'Fundations Unit 4 retest — study', assignedTo: 'm-ella' })

function setup(over: Partial<TodayPictureProps> = {}) {
  const props: TodayPictureProps = {
    viewedDate: day(0),
    isToday: true,
    now: day(5, 22),
    sentence: 'Grampappa at 4, then the rest of the day is open.',
    specials: [{ eventId: 'event-s', who: 'Ella', special: 'Art' }],
    otherAllDay: [],
    dinner: { title: 'Snack-plate dinner', href: '/meals/plan' },
    dayItems: [flight, grampappa, breakfast],
    todo: [homework],
    comingUp: [{ id: 't-9', title: 'Math Unit 5 retest', when: day(0), isAllDay: true }],
    peopleOf: (i) => [iris, ella].filter((m) => m.id === i.assignedTo),
    onSelect: vi.fn(),
    onToggleDone: vi.fn(),
    onOpenTask: vi.fn(),
    onDateChange: vi.fn(),
    ...over,
  }
  render(<MemoryRouter><TodayPicture {...props} /></MemoryRouter>)
  return props
}

describe('TodayPicture', () => {
  it('says what a routine clashes with, and skips it for that day only when asked', async () => {
    const pickup = item({ id: 'routine-ffg', type: 'routine', title: 'Pick up from FFG', startTime: day(17, 15), originalRoutine: { id: 'ffg' } as TimelineItem['originalRoutine'] })
    const skating = item({ id: 'task-sk', type: 'task', title: 'Ice skating', startTime: day(16, 30), endTime: day(17, 30) })
    const onSkipRoutine = vi.fn()
    setup({ dayItems: [pickup, skating], whoOf: () => ['me'], onSkipRoutine })
    expect(screen.getByText('Clashes with Ice skating, 4:30 to 5:30')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Skip Pick up from FFG this time' }))
    expect(onSkipRoutine).toHaveBeenCalledWith(pickup)
  })

  it('draws the day as stops in time order, each with its context', () => {
    setup()
    const stops = within(screen.getByRole('region', { name: 'The day' })).getAllByRole('listitem')
    expect(stops.map((s) => s.textContent)).toEqual([
      expect.stringContaining('Jax’s breakfast'),
      expect.stringContaining('Grampappa'),
      expect.stringContaining('Flight to Boston'),
    ])
    const flightCard = stops[2]
    expect(flightCard).toHaveTextContent('18 min drive')
    expect(flightCard).toHaveTextContent('Overlaps Grampappa by 95 min')
    // Whose it is, by name.
    expect(flightCard).toHaveTextContent('Iris')
  })

  it('says the day in one sentence under the date', () => {
    setup()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Friday, 4 December')
    expect(screen.getByText('Grampappa at 4, then the rest of the day is open.')).toBeInTheDocument()
  })

  it('shows the kids’ specials and dinner as badges', () => {
    setup()
    expect(screen.getByRole('button', { name: /Ella has Art/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Snack-plate dinner/ })).toHaveAttribute('href', '/meals/plan')
  })

  it('ticks and opens, and offers no way to add', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Mark Fundations Unit 4 retest — study done' }))
    expect(props.onToggleDone).toHaveBeenCalledWith(homework)
    await userEvent.click(screen.getByRole('button', { name: /Grampappa, 4:00 PM/ }))
    expect(props.onSelect).toHaveBeenCalledWith('event-g')
    expect(screen.queryByRole('button', { name: /add/i })).not.toBeInTheDocument()
    expect(screen.getByText('To change anything, tell Claude.')).toBeInTheDocument()
  })

  it('leaves events without a tick: only tasks and routines are done from here', () => {
    setup()
    expect(screen.queryByRole('button', { name: /Mark Grampappa/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark Jax’s breakfast done' })).toBeInTheDocument()
  })

  it('offers the way back to today on another day', async () => {
    const props = setup({ isToday: false, viewedDate: day(0) })
    await userEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(props.onDateChange).toHaveBeenCalled()
  })

  it('shows the Inbox in the sky bar with what is waiting in it', () => {
    setup({ inboxCount: 3 })
    const inbox = screen.getByRole('link', { name: 'Inbox, 3 items' })
    expect(inbox).toHaveAttribute('href', '/inbox')
    expect(inbox).toHaveTextContent('3')
  })

  it('shows the Inbox button without a count when it is empty', () => {
    setup({ inboxCount: 0 })
    expect(screen.getByRole('link', { name: 'Inbox' })).toHaveAttribute('href', '/inbox')
  })

  it('offers a grip on the to-dos that keep an order, and not on routines', () => {
    const tidy = item({ id: 'routine-tidy', type: 'routine', title: 'Tidy' })
    const milk = item({ id: 'task-milk', type: 'task', title: 'Milk' })
    setup({ todo: [homework, milk, tidy], canMoveTodo: (i) => i.type === 'task', onMoveTodo: vi.fn() })
    expect(screen.getByRole('button', { name: 'Move Milk' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Move Tidy' })).not.toBeInTheDocument()
  })

  it('has nothing to drag when there is one to-do', () => {
    setup({ canMoveTodo: () => true, onMoveTodo: vi.fn() })
    expect(screen.queryByRole('button', { name: /^Move / })).not.toBeInTheDocument()
  })
})
