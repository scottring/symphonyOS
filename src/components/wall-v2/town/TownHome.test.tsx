import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FamilyMember } from '@/types/family'
import { PAINTED } from '@/lib/town/places'
import { townNotes } from '@/lib/town/townNotes'
import type { CalendarRow, OverviewRow } from '@/lib/wall/activity/overview'
import type { KioskHomeV1Props } from '../activity/kioskHomeTypes'
import { TownHome } from './TownHome'

const now = new Date(2026, 11, 16, 17, 10)
const M = [{ id: 'li', name: 'Liam', color: 'green' }, { id: 'mi', name: 'Mia', color: 'orange' }] as FamilyMember[]
const none = { allDay: [], timed: [] }
/** A calendar row at h:m on the test's Wednesday (or `day` days on). */
const cr = (key: string, title: string, h: number, m = 0, o: Partial<CalendarRow> = {}, day = 0): CalendarRow => ({
  key, title, time: `${h % 12 || 12}:${String(m).padStart(2, '0')}`, end: null, sub: null, owners: [], open: key,
  past: false, now: false, at: new Date(2026, 11, 16 + day, h, m).getTime(), ...o,
})
const hw = { id: 'hw', title: 'Fluency homework', due: 'Tomorrow', late: false, notes: null, dueOn: new Date(2026, 11, 17) }
function props(over: Partial<KioskHomeV1Props> = {}): KioskHomeV1Props {
  return {
    now, pick: { screen: 'home' }, anchors: { morning: null, home: null, dinner: 1110, bedtime: { start: 1200, end: 1260 } }, members: M,
    kids: M.map((member) => ({ member, special: null, tomorrowSpecial: null, bag: [], tomorrowBag: [], papers: [], morning: [], after: [], homework: [hw] })),
    weekend: { rows: [], anytime: [], yesterday: [], tomorrow: [], tomorrowLabel: 'Thursday' }, tomorrow: { label: 'Thursday', outTheDoor: null, specials: [] },
    dinner: null, notes: [], talks: [], ...over,
    town: { notes: townNotes([{ id: 'f', title: 'Defrost the freezer', place: 'kitchen', scheduledFor: now }], now), digest: { text: 'Digest in at 5:03', bad: false }, onOpen: vi.fn(), calendar: none, tomorrowCalendar: none, todo: [], done: [], ...over.town },
  } as unknown as KioskHomeV1Props
}
afterEach(() => vi.useRealTimers())

describe("the kitchen wall's Overview", () => {
  const task = (title: string, owners: string[] = []): OverviewRow => ({
    key: title, title, time: null, note: null, late: false, owners, ids: ['task-' + title], open: null,
  })

  it('shows named and shared responsibilities and keeps the full calendar when filtering', () => {
    vi.useFakeTimers()
    const onOpenWork = vi.fn()
    const base = props({ onOpenWork })
    const todo = [task('Laundry', ['li', 'mi']), task('Sort mail'), task('Recycling', ['mi'])]
    const calendar = { allDay: [], timed: [cr('event-a', 'Skating lesson', 17, 15)] }
    render(<TownHome p={{ ...base, town: { ...base.town!, todo, calendar } }} night={false} />)
    const board = within(screen.getByRole('region', { name: 'Family responsibilities' }))
    expect(board.queryByText('Skating lesson')).toBeNull()
    expect(board.getByRole('button', { name: /Tomorrow Fluency homework Liam & Mia/ })).toBeTruthy()
    fireEvent.click(board.getByRole('button', { name: /Laundry Liam & Mia/ }))
    expect(onOpenWork).toHaveBeenCalledWith('Laundry')
    fireEvent.click(board.getByRole('button', { name: '1 unassigned' }))
    expect(board.getAllByRole('listitem')).toHaveLength(1)
    expect(board.getByText('Sort mail')).toBeTruthy()
    fireEvent.change(board.getByRole('combobox'), { target: { value: 'li' } })
    expect(board.getAllByRole('listitem')).toHaveLength(2)
    expect(board.queryByText('Recycling')).toBeNull()
    expect(board.getByText('Laundry')).toBeTruthy()
    expect(screen.getByText('Skating lesson')).toBeTruthy()
    fireEvent.click(board.getByText('Fluency homework'))
    expect(base.town!.onOpen).toHaveBeenCalledWith('school')
    act(() => vi.advanceTimersByTime(90_000))
    expect(board.getAllByRole('listitem')).toHaveLength(4)
  })

  it('pages without losing a chore and comes back to the family after visiting Town', () => {
    vi.useFakeTimers()
    const base = props({ kids: [], dinner: { title: 'Soup' } as never })
    const todo = Array.from({ length: 7 }, (_, i) => task('Chore ' + i))
    const p = { ...base, town: { ...base.town!, todo, calendar: { timed: [], allDay: [] } } }
    const { rerender } = render(<TownHome p={p} night={false} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(6)
    fireEvent.click(screen.getByRole('button', { name: 'Next responsibilities' }))
    fireEvent.click(screen.getByText('Chore 6'))
    expect(p.town.onOpen).toHaveBeenCalledWith('home')
    rerender(<TownHome p={{ ...p, town: { ...p.town, todo: todo.slice(0, 6) } }} night={false} />)
    expect(screen.getByText('Chore 0')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Town' }))
    expect(screen.getByRole('region', { name: 'The town' })).toBeTruthy()
    act(() => vi.advanceTimersByTime(90_000))
    expect(screen.getByText('Chore 0')).toBeTruthy()
    expect(screen.getAllByText('Soup')).toHaveLength(1)
    expect(p.town.calendar.timed).toHaveLength(0)
  })

  it('checks only the chosen household item, and offers undo after the list updates', () => {
    const base = props({ onCompleteRow: vi.fn(), onUndoRow: vi.fn() })
    const todo = [task('Mail'), { ...task('Tidy'), ids: ['routine-1'] }, { ...task('Both'), ids: ['task-a', 'task-b'] }]
    const show = (rows: OverviewRow[]) => <TownHome p={{ ...base, town: { ...base.town!, todo: rows } }} night={false} />
    const { rerender } = render(show(todo))
    expect(screen.queryByRole('button', { name: 'Mark Both done' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Mark Fluency homework done' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Hide Mail for today' }))
    expect(screen.getByText('Undo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mark Tidy done' }))
    expect(base.onCompleteRow).toHaveBeenCalledWith('routine-1', 'Tidy')
    expect(screen.queryByText('Undo')).toBeNull()
    rerender(show([todo[0], todo[2]]))
    fireEvent.click(screen.getByRole('button', { name: 'Undo Tidy' }))
    expect(base.onUndoRow).toHaveBeenCalledWith('routine-1', 'Tidy')
    expect(base.onCompleteRow).toHaveBeenCalledTimes(1)
  })

  it('retains a parent on a school errand even without a town room', () => {
    const schoolLoose = [{ ...hw, id: 'slip', title: 'Sign permission slip', owners: ['mi'] }]
    render(<TownHome p={props({ kids: [], schoolLoose })} night={false} />)
    expect(screen.getByRole('button', { name: 'Tomorrow Sign permission slip Mia' })).toBeTruthy()
    expect(screen.queryByText('Unassigned', { selector: '.fb-owner' })).toBeNull()
  })

  it('learns only after repeat hides, restores across refreshes and respects assignment and account changes', () => {
    const base = props({ kids: [], onCompleteRow: vi.fn(), onUndoRow: vi.fn() })
    const title = 'A private test label'
    const view = (date: number, assignee = 'mi', displayScope = 'test-board') => {
      const todo = [{ ...task(title, [assignee]), ids: ['routine-123'] }]
      const p = { ...base, now: new Date(2026, 11, date, 7), town: { ...base.town!, displayScope, todo } }
      return <TownHome p={p} night={false} />
    }
    const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
    const hide = () => tap('Hide ' + title + ' for today')
    const { unmount } = render(view(21))
    hide()
    expect(screen.queryByText(title)).toBeNull()
    expect(screen.getByText('Hidden for today')).toBeTruthy()
    expect(screen.queryByText('Keep hidden')).toBeNull()
    expect(localStorage.getItem('symphony.kitchen.visibility.v1.test-board')).not.toContain(title)
    unmount()
    const { rerender } = render(view(21))
    expect(screen.queryByText(title)).toBeNull()
    rerender(view(22))
    expect(screen.getByText(title)).toBeTruthy()
    hide()
    expect(screen.getByText('Hidden again. Keep it hidden?')).toBeTruthy()
    tap('Keep hidden')
    expect(screen.getByText(/Until restored/)).toBeTruthy()
    tap('Back to to-dos')
    rerender(view(23))
    expect(screen.queryByText(title)).toBeNull()
    rerender(view(23, 'li'))
    expect(screen.getByText(title)).toBeTruthy()
    rerender(view(23, 'mi', 'another-board'))
    expect(screen.getByText(title)).toBeTruthy()
    rerender(view(23))
    tap('1 hidden')
    tap('Show ' + title)
    expect(screen.getByText(title)).toBeTruthy()
    hide()
    expect(screen.getByText('Hidden for today')).toBeTruthy()
    tap('Undo')
    expect(screen.getByText(title)).toBeTruthy()
    expect(base.onCompleteRow).not.toHaveBeenCalled()
    expect(base.onUndoRow).not.toHaveBeenCalled()
    localStorage.removeItem('symphony.kitchen.visibility.v1.test-board')
  })

  it('leaves appointments in place, adjusts the unassigned count and limits school hides to today', () => {
    const base = props()
    const calendar = { allDay: [], timed: [cr('event-a', 'Dentist', 17, 15)] }
    const p = { ...base, town: { ...base.town!, displayScope: 'school-test', calendar, todo: [task('Mail')] } }
    render(<TownHome p={p} night={false} />)
    const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
    tap('Hide Mail for today')
    expect(screen.queryByText('1 unassigned')).toBeNull()
    tap('Hide Fluency homework for today')
    expect(screen.getByText('Dentist')).toBeTruthy()
    expect(screen.queryByText('Keep hidden')).toBeNull()
    tap('2 hidden')
    expect(screen.queryByRole('button', { name: 'Keep Fluency homework hidden' })).toBeNull()
    tap('Show Mail')
    tap('Show Fluency homework')
    expect(screen.getByText('1 unassigned')).toBeTruthy()
    localStorage.removeItem('symphony.kitchen.visibility.v1.school-test')
  })

  it('has every building, and a tap goes in', () => {
    const p = props()
    const { container } = render(<TownHome p={p} night={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Town' }))
    for (const b of PAINTED) expect(screen.getByRole('button', { name: new RegExp(`^${b.name}`) })).toBeTruthy()
    expect(container.querySelector('[data-lit="kitchen"]')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Shops/ }))
    expect(p.town!.onOpen).toHaveBeenCalledWith('shops')
  })
  it('has no School list beside the town (Scott, 2026-12-19): the School sign counts its work, which opens it', () => {
    const p = props()
    render(<TownHome p={p} night={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Town' }))
    expect(screen.queryByRole('region', { name: 'School' })).toBeNull()
    expect(screen.queryByText('Fluency homework')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'School, 1 to do' }))
    expect(p.town!.onOpen).toHaveBeenCalledWith('school')
  })
  it('never looks finished when the digest did not come', () => {
    const p = props({ kids: [] })
    render(<TownHome p={{ ...p, town: { ...p.town!, digest: { text: 'No digest since Monday. Check ClassDojo.', bad: true } } }} night={false} />)
    expect(screen.getByRole('status').textContent).toContain('No digest since Monday')
    expect(screen.queryByText(/All done/)).toBeNull()
  })
  it('counts the timed chores on the House sign, and the calendar never ticks (Scott, 2026-12-19)', () => {
    const base = props()
    const todo = [1, 2, 3].map((n) => ({ key: `task-${n}`, title: `Chore ${n}`, time: n === 1 ? '7:30' : null, note: null, late: false, owners: [], ids: [`task-${n}`], open: null }))
    render(<TownHome p={{ ...base, town: { ...base.town!, notes: [], todo, calendar: { allDay: [], timed: [cr('event-a', 'Skating lesson', 17, 15)] } } }} night={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Town' }))
    expect(screen.getByRole('button', { name: /^Home, 3 to do/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Mark .* done$/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /to another day$/ })).toBeNull()
  })
  it('is today’s calendar: by the clock, what is over faded, a line at now, dinner at its time (Scott, 2026-12-19)', () => {
    const onOpenDinner = vi.fn(), base = props({ dinner: { title: 'Turkey chili' } as never, onOpenDinner, onCompleteRow: vi.fn() })
    const timed = [
      cr('event-wake', 'Wake up', 7, 0, { past: true, owners: ['li'] }),
      cr('event-skate', 'Skating lesson', 17, 15, { end: '6:00', sub: 'Ice rink', owners: ['li'] }),
      cr('event-p', 'Piano', 18, 45, { owners: ['li', 'mi'] }),
    ]
    const { container } = render(<TownHome p={{ ...base, town: { ...base.town!, calendar: { allDay: [], timed } } }} night={false} />)
    const cal = screen.getByRole('region', { name: 'Today' })
    expect(cal.textContent).toContain('Wednesday')
    const order = [...cal.querySelectorAll('.th-cal-row b, .th-now')].map((e) => e.textContent)
    expect(order).toEqual(['Wake up', 'Now 5:10', 'Skating lesson', 'Turkey chili', 'Piano'])
    expect(container.querySelector('.th-cal-row.is-past')?.textContent).toContain('Wake up')
    expect(within(cal).getByText('to 6:00')).toBeTruthy()
    expect(within(cal).getByText('Ice rink')).toBeTruthy()
    // One person: their colour on the edge; two or none: the family's.
    expect((within(cal).getByText('Skating lesson').closest('.th-edge') as HTMLElement).style.getPropertyValue('--c')).toBe('green')
    expect((within(cal).getByText('Piano').closest('.th-edge') as HTMLElement).style.getPropertyValue('--c')).toBe('')
    // An appointment has nothing to tick.
    expect(screen.queryByRole('button', { name: 'Mark Skating lesson done' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Town' }))
    expect(within(screen.getByRole('region', { name: 'The town' })).queryByText(/Turkey chili/)).toBeNull()
    fireEvent.click(within(cal).getByText('Turkey chili'))
    expect(onOpenDinner).toHaveBeenCalled()
  })
  it('with no dinner planned, offers Plan dinner at dinner’s time', () => {
    const onOpenDinner = vi.fn()
    render(<TownHome p={props({ onOpenDinner })} night={false} />)
    expect(screen.getByText('Nothing planned yet')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Plan dinner' }))
    expect(onOpenDinner).toHaveBeenCalled()
  })
  it('has the day’s all-day things on top, with who they are for', () => {
    const base = props()
    render(<TownHome p={{ ...base, town: { ...base.town!, calendar: { allDay: [{ key: 'event-b', title: 'Winter break starts', owners: ['li', 'mi'] }, { key: 'special-li', title: 'Liam: Library', owners: ['li'] }], timed: [] } } }} night={false} />)
    const chips = [...document.querySelectorAll('.th-chip')]
    expect(chips.map((c) => c.textContent)).toEqual(['LMWinter break starts', 'LLiam: Library'])
  })
  it('has Coming up under the calendar: day headings, a kid’s special day, and a tap opens the thing', () => {
    const base = props({ onTapRow: vi.fn() })
    const coming = [
      { date: '2026-12-18', label: 'Fri 18', items: [{ key: 'special-s-Liam', title: 'Liam: Art', time: null, owners: ['li'], open: null }, { key: 'event-g', title: 'Grandpa visits', time: '4:00', owners: ['mi'], open: 'event-g' }] },
      { date: '2026-12-20', label: 'Sun 20', items: [{ key: 'event-p', title: 'Pageant', time: null, owners: [], open: 'event-p' }] },
    ]
    render(<TownHome p={{ ...base, town: { ...base.town!, coming } }} night={false} />)
    const sec = screen.getByRole('region', { name: 'Coming up' })
    expect([...sec.querySelectorAll('h2, .th-cday-head, .th-crow b')].map((e) => e.textContent)).toEqual(['Coming up', 'Fri 18', 'Liam: Art', 'Grandpa visits', 'Sun 20', 'Pageant'])
    expect(sec.textContent).toContain('4:00')
    fireEvent.click(within(sec).getByText('Grandpa visits'))
    expect(base.onTapRow).toHaveBeenCalledWith('event-g')
  })
  it('leaves Coming up out when there is nothing', () => {
    const base = props()
    render(<TownHome p={{ ...base, town: { ...base.town!, coming: [] } }} night={false} />)
    expect(screen.queryByRole('region', { name: 'Coming up' })).toBeNull()
  })
  it('at night is tomorrow’s calendar, with no line at now', () => {
    const base = props()
    const tomorrow = { allDay: [{ key: 'special-mi', title: 'Mia: Art', owners: ['mi'] }], timed: [cr('event-soccer', 'Soccer', 16, 0, { owners: ['mi'] }, 1)] }
    render(<TownHome p={{ ...base, town: { ...base.town!, calendar: { allDay: [], timed: [cr('event-x', 'Today’s thing', 19)] }, tomorrowCalendar: tomorrow } }} night />)
    const cal = screen.getByRole('region', { name: 'Tomorrow' })
    expect(cal.textContent).toContain('Thursday')
    expect(cal.textContent).toContain('Soccer')
    expect(cal.textContent).toContain('Mia: Art')
    expect(cal.textContent).not.toContain('Today’s thing')
    expect(cal.querySelector('.th-now')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Today' })).toBeNull()
  })
  it('whole rows only: what is over goes first, then the end of the day, and the footer opens the day', () => {
    // 100 a row, room for three.
    const sh = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight'), ch = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get() { return this.querySelectorAll('.th-cal-row').length * 100 } })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return this.classList.contains('th-side') ? 300 : 0 } })
    try {
      const onOpenDay = vi.fn(), base = props({ dinner: { title: 'Turkey chili' } as never, onOpenDay })
      const timed = [cr('a', 'Wake up', 7, 0, { past: true }), cr('b', 'Breakfast', 8, 0, { past: true }), cr('c', 'Skating', 17, 30), cr('d', 'Piano', 19, 0), cr('e', 'Bath', 19, 30)]
      render(<TownHome p={{ ...base, town: { ...base.town!, calendar: { allDay: [], timed } } }} night={false} />)
      const cal = screen.getByRole('region', { name: 'Today' })
      expect([...cal.querySelectorAll('.th-cal-row b')].map((e) => e.textContent)).toEqual(['Skating', 'Turkey chili', 'Piano'])
      fireEvent.click(screen.getByRole('button', { name: /2 earlier · 1 more tonight/ }))
      expect(onOpenDay).toHaveBeenCalled()
    } finally {
      if (sh) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', sh)
      else Reflect.deleteProperty(HTMLElement.prototype, 'scrollHeight')
      if (ch) Object.defineProperty(HTMLElement.prototype, 'clientHeight', ch)
      else Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight')
    }
  })
  it('counts the day’s to-dos with no time on the House’s sign, which opens it (2026-12-19)', () => {
    const t = (key: string, title: string): OverviewRow => ({ key, title, time: null, note: null, late: false, owners: [], ids: [key], open: null })
    const base = props()
    render(<TownHome p={{ ...base, town: { ...base.town!, notes: [], todo: [t('task-a', 'Paper mail'), t('task-b', 'Laundry'), t('task-c', 'Wrap the gift'), t('routine-d', 'Water plants')] } }} night={false} />)
    // The strip is the calendar: the to-dos aren't on it.
    expect(within(screen.getByRole('region', { name: 'Today' })).queryByText('Paper mail')).toBeNull()
    expect(screen.getByText('Paper mail')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Town' }))
    fireEvent.click(screen.getByRole('button', { name: 'Home, 4 to do' }))
    expect(base.town!.onOpen).toHaveBeenCalledWith('home')
  })
  it('keeps Sense readings on the left with no device controls or calendar entries', () => {
    const turnOff = vi.fn()
    const { container } = render(<TownHome p={props({ homeAlerts: { turnOff, warnings: [
      { id: 'binary_sensor.dryer_power', kind: 'dryer', text: 'Dryer likely finished', note: 'Power stopped at 9:10 AM' },
      { id: 'binary_sensor.electric_vehicle_power', kind: 'ev', text: 'Car is charging', note: 'Since 9:00 AM' },
    ] } })} night={false} />)
    const house = screen.getByRole('status', { name: 'The house' })
    expect(house.closest('.th-overview')).toBeTruthy()
    expect(house.textContent).toContain('Dryer likely finished')
    expect(house.textContent).toContain('Car is charging')
    expect(within(house).queryByRole('button')).toBeNull()
    expect(container.querySelector('.th-side')?.textContent).not.toMatch(/Dryer|charging/)
  })

  it('stays quiet without notices, and only a heater can be turned off from here', () => {
    const turnOff = vi.fn()
    const { rerender } = render(<TownHome p={props({ homeAlerts: { warnings: [], turnOff } })} night={false} />)
    expect(screen.queryByRole('region', { name: 'The house' })).toBeNull()
    rerender(<TownHome p={props({ homeAlerts: { warnings: [
      { id: 'input_boolean.away_mode', kind: 'away', text: 'Away mode is on', note: 'Heaters stay off until it’s turned off' },
      { id: 'switch.office_heater', kind: 'heater', text: 'Office heater is on', note: 'Turns off by itself at 8:42' },
    ], turnOff } })} night={false} />)
    const house = screen.getByRole('status', { name: 'The house' })
    expect(house.textContent).toContain('Away mode is on')
    expect(house.textContent).toContain('Turns off by itself at 8:42')
    // Only the heater has a button, and it only turns off.
    const buttons = within(house).getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual(['Turn off'])
    fireEvent.click(buttons[0])
    expect(turnOff).toHaveBeenCalledWith('switch.office_heater')
  })
})

describe('Review on the kitchen board', () => {
  const title = 'Thank-you note'
  const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  const setup = () => {
    const base = props({ onCompleteRow: vi.fn(), onUndoRow: vi.fn(), onKidDone: vi.fn() })
    const view = (day: number) => <TownHome night={false} p={{ ...base,
      town: { ...base.town!, displayScope: 'review-test' },
      kids: base.kids.map(k => ({ ...k, homework: [{
        ...hw, title, dueOn: new Date(2026, 11, day), late: day < 16,
        due: day < 16 ? 'Late' : 'Tue', notes: 'From the school digest'
      }] })),
    }} />
    return { base, view }
  }
  it('keeps a missed occurrence separate from family completion and hide preferences', () => {
    const { base, view } = setup()
    const key = 'symphony.kitchen.missed.v1.review-test'
    localStorage.removeItem(key)
    const { rerender, unmount } = render(view(14))
    tap('Review ' + title)
    expect(screen.getByText('From the school digest')).toBeTruthy()
    expect(screen.getByText(/date may have been assigned/)).toBeTruthy()
    tap('We missed it')
    expect(screen.queryByText(title)).toBeNull()
    expect(base.onCompleteRow).not.toHaveBeenCalled()
    expect(base.onKidDone).not.toHaveBeenCalled()
    expect(localStorage.getItem('symphony.kitchen.visibility.v1.review-test')).toBeNull()
    expect(localStorage.getItem(key)).not.toContain(title)
    rerender(view(15))
    expect(screen.getByText(title)).toBeTruthy()
    unmount()
    render(view(14))
    tap('1 missed')
    tap('Reopen')
    expect(screen.getByText(title)).toBeTruthy()
    localStorage.removeItem(key)
  })
  it('shows next week’s date before it arrives and completes only the named child', () => {
    const { base, view } = setup()
    render(view(22))
    expect(screen.getByText('Tue, Dec 22')).toBeTruthy()
    tap('Review ' + title)
    expect(screen.queryByText('We missed it')).toBeNull()
    tap('Done for Liam')
    expect(base.onKidDone).toHaveBeenCalledWith('hw', 'li', true)
    expect(base.onCompleteRow).not.toHaveBeenCalled()
  })
  it('completes a shared task once and only offers undo after it leaves', () => {
    const { base, view } = setup()
    const { rerender } = render(view(14))
    tap('Review ' + title)
    tap('Done for everyone')
    expect(base.onCompleteRow).toHaveBeenCalledWith('task-hw', title)
    expect(screen.queryByText('Undo')).toBeNull()
    rerender(<TownHome night={false} p={{ ...base, town: { ...base.town!, displayScope: 'review-test' }, kids: [] }} />)
    tap('Undo ' + title)
    expect(base.onUndoRow).toHaveBeenCalledWith('task-hw', title)
  })
})

it('uses the approved workshop start, preserves parallel calendar rows and shows dinner without a time', () => {
  const base = props()
  const calendar = { allDay: [], timed: [cr('camp', 'Art club', 9, 0, { end: '3:00' }), cr('visit', 'Guest', 9, 30)] }
  const items = [
    { time: 510, len: 60, name: 'Family game' },
    { time: 570, len: 15, name: 'Pack bags' },
    { time: 570, len: 120, name: 'Guest', calendar: true as const, parallel: true as const },
    { time: 600, len: 300, name: 'ArtClub', calendar: true as const },
    { time: 1145, len: 20, name: 'Dinner · Pasta', calendar: true as const },
  ]
  const plan = { date: '2026-12-16', revision: 1, items }
  const show = (h: number, m: number) => <TownHome p={{ ...base, now: new Date(2026, 11, 16, h, m), town: { ...base.town!, plan, calendar } }} night={false} />
  const { rerender } = render(show(8, 46))
  const board = screen.getByRole('region', { name: 'Family plan' })
  expect(board.querySelector('[aria-current]')?.textContent).toContain('Family game')
  const strip = screen.getByRole('region', { name: 'Today' })
  expect(strip.textContent).toMatch(/9:30.*Guest.*10:00.*ArtClub.*Tonight.*Pasta/)
  expect(strip.textContent).not.toMatch(/7:05|6:30|9:00/)
  expect(board.textContent).not.toMatch(/Guest|Pasta/)
  rerender(show(9, 30))
  expect(board.querySelector('[aria-current]')?.textContent).toContain('Pack bags')
  fireEvent.click(screen.getByRole('button', {name: 'Family to-dos'}))
  expect(screen.getByRole('region', { name: 'Family responsibilities' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', {name: /Our day/}))
  rerender(show(10, 0))
  expect(screen.getByRole('region', {name:'Family plan'}).querySelector('[aria-current]')?.textContent).toContain('ArtClub')
})
