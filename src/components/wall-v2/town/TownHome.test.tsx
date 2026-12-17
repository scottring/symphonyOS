import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FamilyMember } from '@/types/family'
import { PAINTED } from '@/lib/town/places'
import { townNotes } from '@/lib/town/townNotes'
import type { KioskHomeV1Props } from '../activity/kioskHomeTypes'
import { TownHome } from './TownHome'

const now = new Date(2026, 11, 16, 17, 10)
const M = [{ id: 'li', name: 'Liam', color: 'green' }, { id: 'mi', name: 'Mia', color: 'orange' }] as FamilyMember[]
const hw = { id: 'hw', title: 'Fluency homework', due: 'Tomorrow', late: false, notes: null, dueOn: new Date(2026, 11, 17) }
function props(over: Partial<KioskHomeV1Props> = {}): KioskHomeV1Props {
  return {
    now, pick: { screen: 'home' }, anchors: { morning: null, home: null, dinner: 1110, bedtime: { start: 1200, end: 1260 } }, members: M,
    kids: M.map((member) => ({ member, special: null, tomorrowSpecial: null, bag: [], tomorrowBag: [], papers: [], morning: [], after: [], homework: [hw] })),
    weekend: { rows: [], anytime: [], yesterday: [], tomorrow: [], tomorrowLabel: 'Thursday' }, tomorrow: { label: 'Thursday', outTheDoor: null, specials: [] },
    dinner: null, notes: [], talks: [], ...over,
    town: { notes: townNotes([{ id: 'f', title: 'Defrost the freezer', place: 'kitchen', scheduledFor: now }], now), digest: { text: 'Digest in at 5:03', bad: false }, onOpen: vi.fn(), today: [], ahead: [], done: [], ...over.town },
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
  it('each child ticks their own, can take it back, and the row goes when both are done', () => {
    vi.useFakeTimers()
    const onKidDone = vi.fn()
    const p = props({ onKidDone })
    const { rerender } = render(<TownHome p={p} night={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Liam: mark Fluency homework done' }))
    expect(onKidDone).toHaveBeenLastCalledWith('hw', 'li', true)
    // The wall re-read its day: Liam no longer owes it, but the row is as it was.
    const after = props({ onKidDone, kids: p.kids.map((k, i) => (i ? k : { ...k, homework: [] })) })
    rerender(<TownHome p={after} night={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Liam: Fluency homework, done. Tap to undo' }))
    expect(onKidDone).toHaveBeenLastCalledWith('hw', 'li', false)
    rerender(<TownHome p={p} night={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Liam: mark Fluency homework done' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mia: mark Fluency homework done' }))
    rerender(<TownHome p={props({ onKidDone, kids: p.kids.map((k) => ({ ...k, homework: [] })) })} night={false} />)
    expect(screen.getByText('Fluency homework')).toBeTruthy()
    act(() => { vi.advanceTimersByTime(7000) })
    expect(screen.queryByText('Fluency homework')).toBeNull()
    expect(screen.getByText('All done. Nothing is due.')).toBeTruthy()
  })
  it('never looks finished when the digest did not come', () => {
    const p = props({ kids: [] })
    render(<TownHome p={{ ...p, town: { ...p.town!, digest: { text: 'No digest since Monday. Check ClassDojo.', bad: true } } }} night={false} />)
    expect(screen.getByRole('status').textContent).toContain('No digest since Monday')
    expect(screen.queryByText(/All done/)).toBeNull()
  })
  it('School has what is due or late; the rest waits behind its heading, which opens the School page', () => {
    const onOpenSchool = vi.fn(), base = props()
    const work = [hw, { ...hw, id: 'late', title: 'Reading log', due: 'Late', late: true, dueOn: new Date(2026, 11, 14) }, { ...hw, id: 'far', title: 'Arrays project', due: 'Jan 11', dueOn: new Date(2027, 0, 11) }]
    const ask = (title: string) => ({ title, when: 'Today', inDays: 0, optional: false })
    render(<TownHome p={{ ...base, onOpenSchool, kids: base.kids.map((k) => ({ ...k, homework: work })), board: { school: [ask('Return the bazaar envelope'), ask('Vote in the door contest')] } as never, town: { ...base.town!, done: ['Return bazaar envelope'] } }} night={false} />)
    expect(screen.getByText('Was due Monday')).toBeTruthy()
    expect(screen.getByText('Vote in the door contest')).toBeTruthy()
    expect(screen.queryByText('Return the bazaar envelope')).toBeNull()
    expect(screen.queryByText('Arrays project')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'School, 2 more. Open' }))
    expect(onOpenSchool).toHaveBeenCalled()
  })
  it('a routine is ticked where it stands, for everyone on it, and can be taken back', () => {
    const onCompleteRow = vi.fn(), onUndoRow = vi.fn(), base = props()
    const r = { key: 'routine-a', title: 'Puzzles', time: null, note: 'Was 6:45', late: true, owners: ['li', 'mi'], ids: ['routine-a', 'routine-b'], open: 'routine-a' }
    render(<TownHome p={{ ...base, onCompleteRow, onUndoRow, town: { ...base.town!, today: [r] } }} night={false} />)
    expect(screen.getByText('Was 6:45, Liam and Mia')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mark Puzzles done' }))
    expect(onCompleteRow.mock.calls.map((c) => c[0])).toEqual(['routine-a', 'routine-b'])
    fireEvent.click(screen.getByRole('button', { name: 'Puzzles, done. Tap to undo' }))
    expect(onUndoRow).toHaveBeenCalledTimes(2)
  })
  it('with nothing left today, the lawn says the next appointment, and only there', () => {
    const base = props()
    const a = (key: string, title: string, time: string) => ({ key, title, time, note: null, late: false, owners: [], ids: [], open: null })
    render(<TownHome p={{ ...base, town: { ...base.town!, ahead: [a('1', 'Winter break', 'Fri'), a('2', 'Grandpa', 'Fri 4:00')] } }} night={false} />)
    expect(screen.getByText('Next, Fri 4:00')).toBeTruthy()
    expect(screen.getAllByText('Grandpa')).toHaveLength(1)
  })
  it('opens dinner from its card', () => {
    const onOpenDinner = vi.fn()
    render(<TownHome p={props({ dinner: { title: 'Turkey chili' } as never, onOpenDinner })} night={false} />)
    fireEvent.click(screen.getByRole('button', { name: /^Dinner/ }))
    expect(onOpenDinner).toHaveBeenCalled()
  })
})
