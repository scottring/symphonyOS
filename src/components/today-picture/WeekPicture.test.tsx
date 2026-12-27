import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { JournalDay, JournalEntry } from '@/lib/week/journalDays'
import type { Task } from '@/types/task'
import type { FamilyMember } from '@/types/family'
import { WeekPicture, weekSentence, type WeekPictureProps } from './WeekPicture'

vi.mock('@/hooks/useSceneryPreferences', () => ({ useSceneryPreferences: () => ({ showScenery: true, sceneryBackground: 'overlook' }) }))

const at = (d: number, h = 0, m = 0) => new Date(2026, 10, d, h, m)
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function day(d: number, entries: JournalEntry[] = []): JournalDay {
  const date = at(d)
  return { date, key: ymd(date), notes: [], entries, foldedRoutines: [], available: [], dinners: [] }
}
const entry = (over: Partial<JournalEntry> & Pick<JournalEntry, 'id' | 'kind' | 'title'>): JournalEntry => ({ completed: false, ...over })

const iris = { id: 'm-iris', name: 'Iris Kaufman', color: 'teal' } as unknown as FamilyMember
const boxing = entry({ id: 'event-b', kind: 'event', title: 'Boxing', time: at(26, 9) })
const party = entry({ id: 'task-p', kind: 'task', title: 'Party setup', time: at(28, 16), people: ['m-iris'] })
const hiddenRoutine = entry({ id: 'routine-r-day0', kind: 'routine', title: 'Bedtime', routineId: 'r' })

function setup(over: Partial<WeekPictureProps> = {}) {
  const props: WeekPictureProps = {
    weekStart: at(25),
    days: [day(25), day(26, [boxing]), day(27), day(28, [party, hiddenRoutine]), day(29), day(30), { ...day(30), date: new Date(2026, 11, 1), key: '2026-12-01' }],
    weekList: [{ id: 'w1', title: 'Book the dentist', completed: false } as Task],
    isCurrent: true,
    now: at(27, 10),
    forecast: {},
    members: [iris],
    inboxCount: 2,
    onPrev: vi.fn(), onNext: vi.fn(), onThisWeek: vi.fn(),
    onSelect: vi.fn(), onToggleEntry: vi.fn(), onToggleTask: vi.fn(),
    ...over,
  }
  render(<MemoryRouter><WeekPicture {...props} /></MemoryRouter>)
  return props
}

describe('WeekPicture', () => {
  it('draws each day with what is on it, whose it is, and today marked', () => {
    setup()
    const sat = screen.getByRole('listitem', { name: 'Saturday, November 28' })
    expect(within(sat).getByRole('button', { name: /^Party setup/ })).toHaveTextContent('Iris')
    // A routine is on the week only when it is tagged for it.
    expect(within(sat).queryByText('Bedtime')).not.toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: 'Friday, November 27' })).toHaveClass('is-today')
    expect(screen.getByRole('listitem', { name: 'Wednesday, November 25' })).toHaveTextContent('No entries shown')
  })

  it('ticks a task done and opens a thing when tapped; events have no tick', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Mark Party setup done' }))
    expect(props.onToggleEntry).toHaveBeenCalledWith(party, expect.objectContaining({ key: '2026-11-28' }))
    await userEvent.click(screen.getByRole('button', { name: /^Boxing/ }))
    expect(props.onSelect).toHaveBeenCalledWith('event-b')
    expect(screen.queryByRole('button', { name: 'Mark Boxing done' })).not.toBeInTheDocument()
  })

  it('keeps the week list, the Inbox and the week arrows', async () => {
    const props = setup({ planner: <button>Plan my week with AI</button> })
    await userEvent.click(screen.getByRole('button', { name: 'Mark Book the dentist done' }))
    expect(props.onToggleTask).toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Inbox, 2 items' })).toHaveAttribute('href', '/inbox')
    await userEvent.click(screen.getByRole('button', { name: 'Next week' }))
    expect(props.onNext).toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Week' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Plan my week with AI' })).toBeInTheDocument()
  })

  it('offers the way back from another week', () => {
    setup({ isCurrent: false })
    expect(screen.getByRole('button', { name: 'This week' })).toBeInTheDocument()
  })
})

describe('weekSentence', () => {
  it('says how much, the busiest day and the list', () => {
    const busy = day(28, [party, entry({ id: 'e2', kind: 'event', title: 'A' }), entry({ id: 'e3', kind: 'event', title: 'B' })])
    expect(weekSentence([day(26, [boxing]), busy], 2, null)).toBe('4 things on the days; Saturday is the busiest, with 3. 2 more on the week’s list.'.replace('’', "'"))
    expect(weekSentence([day(26)], 0, null)).toBe('No entries on these days.')
  })
})
