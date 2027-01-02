import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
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
  // Scott, 2027-01-01: unfinished work left Today and sat unseen in the Inbox.
  it('marks a late step as late too, never as plain work for today', () => {
    setup({ todo: [homework, item({ id: 'task-step', type: 'task', title: 'Measure the shelf', isSubtask: true, originalTask: { id: 'step', title: 'Measure the shelf', scheduledFor: new Date(2026, 10, 30) } as TimelineItem['originalTask'] })] })
    expect(within(screen.getByRole('region', { name: /^Late/ })).getByText('Measure the shelf')).toBeVisible()
  })
  it('keeps late work on Today, marked with its day, and folds the rest in plain sight', async () => {
    const late = (n: number) => item({ id: `task-l${n}`, type: 'task', title: `Late thing ${n}`, originalTask: { id: `l${n}`, title: `Late thing ${n}`, scheduledFor: new Date(2026, 11, 4 - n) } as TimelineItem['originalTask'] })
    const props = setup({ todo: [homework, ...[1, 2, 3, 4, 5, 6, 7].map(late)] })
    const section = screen.getByRole('region', { name: /^Late/ })
    expect(within(section).getByRole('heading')).toHaveTextContent('Late 7')
    expect(within(section).getByText('From Thu, Dec 3')).toBeVisible()
    expect(within(section).getByText('2 more late')).toBeVisible()
    expect(within(section).queryByText(homework.title)).toBeNull()
    await userEvent.click(within(section).getByRole('button', { name: 'Mark Late thing 1 done' }))
    expect(props.onToggleDone).toHaveBeenCalledWith(expect.objectContaining({ id: 'task-l1' }))
    cleanup()
    setup({ isToday: false, todo: [late(1)] })
    expect(screen.queryByRole('region', { name: /^Late/ })).toBeNull()
  })

  it('filters only responsibilities and keeps the next calendar stop within reach', async () => {
    setup({ members: [iris, ella], meId: iris.id, sentence: null })
    await userEvent.selectOptions(screen.getByLabelText('Show responsibilities for'), iris.id)
    expect(screen.queryByText(breakfast.title)).toBeNull()
    expect(screen.getByText('Up next · 4:00 PM')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Grampappa' })).toBeVisible()
    await userEvent.selectOptions(screen.getByLabelText('Show responsibilities for'), ella.id)
    expect(screen.getByText(breakfast.title)).toBeVisible()
  })

  it('narrows the whole page by area, by person, or by both, and says what is left out (Scott, 2027-01-01)', async () => {
    const t = (id: string, context: 'work' | 'family' | 'personal' | null, who?: string) => item({ id, type: 'task', title: id, context, assignedTo: who })
    setup({ members: [iris, ella], meId: iris.id, sentence: null,
      dayItems: [flight, { ...grampappa, context: 'family' }, item({ id: 'event-w', type: 'event', title: 'Staff meeting', startTime: day(10), endTime: day(11), context: 'work' })],
      todo: [t('Invoice', 'work'), t('Lunches', 'family', ella.id), t('Lightbulbs', 'family', iris.id), t('Vitamins', 'personal'), t('Loose end', null)],
      comingUp: [{ id: 'a', title: 'Forms due', when: day(0), isAllDay: true, context: 'family', owners: [iris.id] }, { id: 'b', title: 'Payroll', when: day(0), isAllDay: true, context: 'work' }],
      carried: (keep) => keep({ owners: [], context: 'work' }) && <p>Carried work</p> })
    const on = () => ['Invoice', 'Lunches', 'Lightbulbs', 'Vitamins', 'Loose end', 'Staff meeting', 'Grampappa', 'Ella has Art', 'Forms due', 'Payroll', 'Carried work'].filter((x) => within(screen.getByTestId('today-picture')).queryAllByText(x).some((el) => !el.closest('.tk-headline')))
    const everything = on()
    expect(everything).toHaveLength(11)
    await userEvent.click(screen.getByRole('button', { name: 'Work' }))
    expect(on()).toEqual(['Invoice', 'Staff meeting', 'Payroll', 'Carried work'])
    expect(screen.getByText(/3 more on the calendar/)).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Work' }))
    await userEvent.click(screen.getByRole('button', { name: 'Family' }))
    await userEvent.selectOptions(screen.getByLabelText('Show responsibilities for'), iris.id)
    expect(on()).toEqual(['Lightbulbs', 'Grampappa', 'Forms due'])
    await userEvent.click(screen.getByRole('button', { name: 'Personal' }))
    expect(on()).toEqual(['Lightbulbs', 'Vitamins', 'Grampappa', 'Forms due'])
    await userEvent.click(screen.getAllByRole('button', { name: 'Show all' })[0])
    expect(on()).toEqual(everything)
  })

  it('hides and restores locally without completing, skipping or changing the kitchen', async () => {
    const kitchen = 'symphony.kitchen.visibility.v1.test-web'
    const saved = localStorage.getItem(kitchen)
    const props = setup({ userId: 'test-web', onSkipRoutine: vi.fn() })
    const hide = () => userEvent.click(screen.getByRole('button', { name: 'Hide Jax’s breakfast for today' }))
    await hide()
    expect(screen.queryByText(breakfast.title)).toBeNull()
    await userEvent.click(screen.getByText('Undo'))
    await hide()
    await userEvent.click(screen.getByText('1 hidden'))
    await userEvent.click(screen.getByRole('button', { name: 'Show Jax’s breakfast' }))
    expect(screen.getByRole('button', { name: 'Mark Jax’s breakfast done' })).toBeVisible()
    expect(props.onToggleDone).not.toHaveBeenCalled()
    expect(props.onSkipRoutine).not.toHaveBeenCalled()
    expect(localStorage.getItem(kitchen)).toBe(saved)
  })

  it('keeps finished chores available for undo without offering to hide them', async () => {
    const done = { ...homework, completed: true }
    const props = setup({ todo: [done] })
    await userEvent.click(screen.getByText('1 finished'))
    expect(screen.queryByRole('button', { name: /Hide Fundations/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /Mark Fundations.*not done/ }))
    expect(props.onToggleDone).toHaveBeenCalledWith(done)
  })

  it('counts only unclaimed open family work and can return to everyone', async () => {
    const loose = item({ type: 'task', id: 'loose', title: 'Return the books', context: 'family' })
    setup({ members: [iris, ella], meId: iris.id, todo: [loose, homework,
      { ...loose, id: 'private', title: 'Private notes', context: 'personal' },
      { ...loose, id: 'skipped', title: 'Water plants', skipped: true },
      { ...loose, id: 'finished', title: 'Feed cat', completed: true },
    ] })
    expect(screen.getByText('1 skipped')).toBeVisible()
    expect(screen.getByText('1 finished')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '1 unassigned' }))
    expect(screen.getByText(loose.title)).toBeVisible()
    expect(screen.getByText('Grampappa')).toBeVisible()
    expect(screen.queryByText('Private notes')).toBeNull()
    expect(screen.queryByText(breakfast.title)).toBeNull()
    await userEvent.click(screen.getByText('Show all'))
    expect(screen.getByText(breakfast.title)).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Hide Return the books for today' }))
    expect(screen.queryByText('1 unassigned')).toBeNull()
  })

  it('offers quick undo only on a confirmed completion in this view', async () => {
    function Sample() {
      const [completed, setCompleted] = useState(false)
      return <TodayPicture viewedDate={day(0)} isToday now={day(6)} sentence={null} dinner={null}
        specials={[]} otherAllDay={[]} dayItems={[]} todo={[{ ...homework, completed }]} comingUp={[]}
        peopleOf={() => [ella]} onSelect={vi.fn()} onOpenTask={vi.fn()} onDateChange={vi.fn()}
        onToggleDone={row => setCompleted(!row.completed)} />
    }
    render(<MemoryRouter><Sample /></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: /Mark Fundations.*study done/ }))
    await userEvent.click(screen.getByRole('button', { name: /Undo completing Fundations/ }))
    expect(screen.getByRole('button', { name: /Mark Fundations.*study done/ })).toBeVisible()
    expect(screen.queryByText('Undo')).toBeNull()
  })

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
    const stops = within(screen.getByRole('region', { name: 'On the calendar' })).getAllByRole('listitem').filter((s) => !s.textContent?.includes('Ella has'))
    expect(stops.map((s) => s.textContent)).toEqual([
      expect.stringContaining('Grampappa'),
      expect.stringContaining('Flight to Boston'),
    ])
    expect(within(screen.getByRole('region', { name: 'To do' })).getByText('Jax’s breakfast')).toBeVisible()
    const flightCard = stops[1]
    expect(flightCard).toHaveTextContent('18 min drive')
    expect(flightCard).toHaveTextContent('Overlaps Grampappa by 95 min')
    // Whose it is, by name.
    expect(flightCard).toHaveTextContent('Iris')
  })

  it('says the day in one sentence under the date', () => {
    setup()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Friday, December 4')
    expect(screen.getByText('Grampappa at 4, then the rest of the day is open.')).toBeInTheDocument()
  })

  it('names what is under way, then says the plans are over', () => {
    setup({ sentence: null, now: day(16, 30) })
    expect(screen.getByText('Now · Until 8:00 PM')).toBeVisible()
    cleanup()
    setup({ sentence: null, now: day(21) })
    expect(screen.getByText('No more plans')).toBeVisible()
    cleanup()
    setup({ sentence: null, dayItems: [] })
    expect(screen.getByText('No plans')).toBeVisible()
  })

  // Scott, 2027-01-02: "No plans" over a day with skating at 3 and dinner at 6.
  it('counts a to-do with a start and an end as a plan', () => {
    const skating = item({ id: 'task-sk', type: 'task', title: 'Ice skating with the kids', startTime: day(15), endTime: day(17) })
    const call = item({ id: 'task-call', type: 'task', title: 'Call the bank', startTime: day(10) })
    setup({ sentence: null, dayItems: [skating, call], now: day(8) })
    expect(screen.getByText('Up next · 3:00 PM')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Ice skating with the kids' })).toBeVisible()
    expect(screen.queryByText('No plans')).toBeNull()
    cleanup()
    // A bare time is a to-do, not a plan.
    setup({ sentence: null, dayItems: [call], now: day(8) })
    expect(screen.getByText('No plans')).toBeVisible()
  })

  it('says a one-off counts as the routine it looks like, and warns once they are kept apart', () => {
    const outing = item({ id: 'routine-out', type: 'routine', title: 'Family outing: walk, bike ride or hike', startTime: day(8), assignedTo: 'm-iris', originalRoutine: { id: 'out' } as TimelineItem['originalRoutine'] })
    const walk = item({ id: 'task-walk', type: 'task', title: 'Family walk', startTime: day(8), endTime: day(9, 30), assignedTo: 'm-iris' })
    const whoOf = (i: TimelineItem) => (i.assignedTo ? [i.assignedTo] : [])
    setup({ sentence: null, dayItems: [outing, walk], whoOf, onSkipRoutine: vi.fn() })
    expect(screen.getByText('Today’s Family walk counts as this')).toBeVisible()
    expect(screen.queryByText(/Clashes with/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Skip Family outing/ })).toBeNull()
    cleanup()
    setup({ sentence: null, dayItems: [outing, walk], whoOf, onSkipRoutine: vi.fn(), said: () => 'apart' })
    expect(screen.getByText(/Clashes with Family walk/)).toBeVisible()
  })

  it('never calls a day clear when the calendar could not be read', () => {
    setup({ sentence: null, dayItems: [], calendarState: 'down' })
    expect(screen.getAllByText('Can’t reach the calendar right now')).toHaveLength(2)
    expect(screen.queryByText('No plans')).toBeNull()
  })

  it('leaves the clock to today', () => {
    setup({ isToday: false, sentence: null })
    expect(document.querySelector('.tk-clock')).toBeNull()
    expect(screen.getByText('First · 4:00 PM')).toBeVisible()
  })

  it('explains a school break once and restores only the viewed day', async () => {
    const onShowSchool = vi.fn()
    const reason = 'School Winter Break'
    setup({ specials: [], otherAllDay: [{ id: 'break', title: reason }], schoolOff: { reason, names: ['FFG pickup'], shown: false }, onShowSchool })
    expect(screen.getAllByText(reason)).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Show for this day' }))
    expect(onShowSchool).toHaveBeenCalledWith(true)
  })

  it('shows the kids’ specials and dinner as badges', () => {
    setup()
    expect(screen.getByRole('button', { name: /Ella has Art/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Snack-plate dinner/ })).toHaveAttribute('href', '/meals/plan')
  })

  it('ticks and opens, with one bar to talk or add', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Mark Fundations Unit 4 retest — study done' }))
    expect(props.onToggleDone).toHaveBeenCalledWith(homework)
    expect(screen.queryByText('Undo')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /Grampappa, 4:00 PM/ }))
    expect(props.onSelect).toHaveBeenCalledWith('event-g')
    expect(screen.getByRole('form', { name: 'Talk to Symphony' })).toBeInTheDocument()
    expect(screen.queryByText(/tell Claude/)).toBeNull()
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

it('keeps a conflicting pickup editable alongside the separate activity', async () => {
  const task = item({ id: 'task-p', type: 'task', title: 'School pickup', startTime: day(15) })
  const props = setup({
    checkSchoolPickup: true, dayItems: [task], todo: [task],
    comingUp: [
      { id: 'p', title: 'Pick up kids at school', when: day(15), isAllDay: false, pickupConflict: true },
      { id: 's', title: 'Ice skating', when: day(16), isAllDay: false },
    ],
  })
  expect(screen.getByText('No school · Check pickup')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Ice skating' })).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: /Check pickup.*Pick up kids/ }))
  expect(props.onOpenTask).toHaveBeenCalledWith('p')
})

it('keeps the strip for the calendar: dated work to come folds under the to-do list', async () => {
  const props = setup({ comingUp: [{ id: 't-9', title: 'Email the camp', when: day(0), isAllDay: true }] })
  const strip = screen.getByRole('complementary', { name: 'Calendar and dinner' })
  expect(within(strip).queryByText('Email the camp')).toBeNull()
  await userEvent.click(screen.getByText('1 coming up'))
  await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Email the camp' }))
  expect(props.onOpenTask).toHaveBeenCalledWith('t-9')
})
