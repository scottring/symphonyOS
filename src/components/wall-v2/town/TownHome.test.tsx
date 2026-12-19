import { fireEvent, render, screen, within } from '@testing-library/react'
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
  key, title, time: `${h % 12 || 12}:${String(m).padStart(2, '0')}`, end: null, sub: null, owners: [], ids: [], open: key,
  past: false, now: false, kind: 'event', at: new Date(2026, 11, 16 + day, h, m).getTime(), ...o,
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
  it('has every building, and a tap goes in', () => {
    const p = props()
    const { container } = render(<TownHome p={p} night={false} />)
    for (const b of PAINTED) expect(screen.getByRole('button', { name: new RegExp(`^${b.name}`) })).toBeTruthy()
    expect(container.querySelector('[data-lit="kitchen"]')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Shops/ }))
    expect(p.town!.onOpen).toHaveBeenCalledWith('shops')
  })
  it('has no School list beside the town (Scott, 2026-12-19): the School sign counts its work, which opens it', () => {
    const p = props()
    render(<TownHome p={p} night={false} />)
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
  it('a routine is ticked where it stands, for everyone on it, and can be taken back', () => {
    const onCompleteRow = vi.fn(), onUndoRow = vi.fn(), base = props()
    const r = cr('routine-a', 'Puzzles', 18, 45, { kind: 'routine', owners: ['li', 'mi'], ids: ['routine-a', 'routine-b'] })
    render(<TownHome p={{ ...base, onCompleteRow, onUndoRow, town: { ...base.town!, calendar: { allDay: [], timed: [r] } } }} night={false} />)
    expect(screen.getByRole('img', { name: 'Liam and Mia' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mark Puzzles done' }))
    expect(onCompleteRow.mock.calls.map((c) => c[0])).toEqual(['routine-a', 'routine-b'])
    fireEvent.click(screen.getByRole('button', { name: 'Puzzles, done. Tap to undo' }))
    expect(onUndoRow).toHaveBeenCalledTimes(2)
  })
  it('is today’s calendar: by the clock, what is over faded, a line at now, dinner at its time (Scott, 2026-12-19)', () => {
    const onOpenDinner = vi.fn(), base = props({ dinner: { title: 'Turkey chili' } as never, onOpenDinner, onCompleteRow: vi.fn() })
    const timed = [
      cr('event-wake', 'Wake up', 7, 0, { past: true, owners: ['li'] }),
      cr('event-skate', 'Skating lesson', 17, 15, { end: '6:00', sub: 'Ice rink', owners: ['li'] }),
      cr('routine-p', 'Puzzles', 18, 45, { kind: 'routine', ids: ['routine-p'], owners: ['li', 'mi'] }),
    ]
    const { container } = render(<TownHome p={{ ...base, town: { ...base.town!, calendar: { allDay: [], timed } } }} night={false} />)
    const cal = screen.getByRole('region', { name: 'Today' })
    expect(cal.textContent).toContain('Wednesday')
    const order = [...cal.querySelectorAll('.th-cal-row b, .th-now')].map((e) => e.textContent)
    expect(order).toEqual(['Wake up', 'Now 5:10', 'Skating lesson', 'Turkey chili', 'Puzzles'])
    expect(container.querySelector('.th-cal-row.is-past')?.textContent).toContain('Wake up')
    expect(within(cal).getByText('to 6:00')).toBeTruthy()
    expect(within(cal).getByText('Ice rink')).toBeTruthy()
    // One person: their colour on the edge; two or none: the family's.
    expect((within(cal).getByText('Skating lesson').closest('.th-edge') as HTMLElement).style.getPropertyValue('--c')).toBe('green')
    expect((within(cal).getByText('Puzzles').closest('.th-edge') as HTMLElement).style.getPropertyValue('--c')).toBe('')
    // An appointment has nothing to tick; a routine does.
    expect(screen.queryByRole('button', { name: 'Mark Skating lesson done' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Mark Puzzles done' })).toBeTruthy()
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
  it('a timed task can be moved to another day; a routine can’t', () => {
    const onOpenWork = vi.fn(), base = props()
    const timed = [cr('task-prius', 'Get the Prius washed', 18, 0, { kind: 'task', ids: ['task-prius'] }), cr('routine-r', 'Puzzles', 18, 45, { kind: 'routine', ids: ['routine-r'] })]
    render(<TownHome p={{ ...base, onOpenWork, town: { ...base.town!, calendar: { allDay: [], timed } } }} night={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Move Get the Prius washed to another day' }))
    expect(onOpenWork).toHaveBeenCalledWith('prius')
    expect(screen.queryByRole('button', { name: 'Move Puzzles to another day' })).toBeNull()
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
      if (ch) Object.defineProperty(HTMLElement.prototype, 'clientHeight', ch)
    }
  })
  it('counts the day’s to-dos with no time on the House’s sign, which opens it (2026-12-19)', () => {
    const t = (key: string, title: string): OverviewRow => ({ key, title, time: null, note: null, late: false, owners: [], ids: [key], open: null })
    const base = props()
    render(<TownHome p={{ ...base, town: { ...base.town!, notes: [], todo: [t('task-a', 'Paper mail'), t('task-b', 'Laundry'), t('task-c', 'Wrap the gift'), t('routine-d', 'Water plants')] } }} night={false} />)
    // The strip is the calendar: the to-dos aren't on it.
    expect(screen.queryByText('Paper mail')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Home, 4 to do' }))
    expect(base.town!.onOpen).toHaveBeenCalledWith('home')
  })
  it('shows the house only when Away mode or a heater is on, and a heater turns off from here', () => {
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
