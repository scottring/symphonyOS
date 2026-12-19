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
  it('counts the timed chores on the House sign, and the calendar never ticks (Scott, 2026-12-19)', () => {
    const base = props()
    const todo = [1, 2, 3].map((n) => ({ key: `task-${n}`, title: `Chore ${n}`, time: n === 1 ? '7:30' : null, note: null, late: false, owners: [], ids: [`task-${n}`], open: null }))
    render(<TownHome p={{ ...base, town: { ...base.town!, notes: [], todo, calendar: { allDay: [], timed: [cr('event-a', 'Skating lesson', 17, 15)] } } }} night={false} />)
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
