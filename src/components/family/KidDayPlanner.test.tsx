import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { KidDayPlanner, type KidDayPlannerProps } from './KidDayPlanner'
import type { KidDay } from '@/lib/kids/kidDay'

const NOW = new Date(2026, 11, 31, 18, 10)
const saved: KidDay = {
  day: '2026-12-31', earnsFor: '2027-01-01', tomorrow: '', marks: {},
  blocks: [
    { id: 'ball', start: '17:00', what: 'Throw the ball', goal: 'I come in.', earns: true }, { id: 'dinner', start: '18:00', what: 'Dinner', goal: '', earns: true },
    { id: 'book', start: '19:00', what: 'Book', goal: '', earns: true }, { id: 'bed', start: '20:00', what: 'Bed', goal: '', earns: false },
  ],
}
function show(over: Partial<KidDayPlannerProps> = {}) {
  const p = { onDay: vi.fn(), onSave: vi.fn().mockResolvedValue(true), onMark: vi.fn().mockResolvedValue(true), onTalk: vi.fn(), ...over }
  render(<KidDayPlanner name="Kaleb" today="2026-12-31" now={NOW} day="2026-12-31" saved={saved} last={null} elsewhere={() => 0} {...p} />)
  return p
}
const say = (words: string) => { fireEvent.change(screen.getByLabelText('Tell Symphony what to change'), { target: { value: words } }); fireEvent.click(screen.getByRole('button', { name: 'Send' })) }

describe('KidDayPlanner', () => {
  it('marks an hour in one tap, only once it has started', async () => {
    const p = show()
    fireEvent.click(within(screen.getByRole('group', { name: 'Minutes for Throw the ball' })).getByRole('button', { name: /^20/ }))
    await waitFor(() => expect(p.onMark).toHaveBeenCalledWith('ball', 20))
    expect(screen.queryByRole('group', { name: 'Minutes for Book' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Minutes for Bed' })).toBeNull()
  })

  it('a second tap on the same number takes a mis-tap back', async () => {
    const p = show({ saved: { ...saved, marks: { ball: 20 } } })
    fireEvent.click(within(screen.getByRole('group', { name: 'Minutes for Throw the ball' })).getByRole('button', { name: /^20/ }))
    await waitFor(() => expect(p.onMark).toHaveBeenCalledWith('ball', null))
  })

  it('starts an evening that earns for tomorrow, saved only on Start', async () => {
    const p = show({ saved: null })
    fireEvent.click(screen.getByRole('button', { name: /An evening after an outing/ }))
    expect(p.onSave).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Start this day' }))
    await waitFor(() => expect(p.onSave).toHaveBeenCalledWith(expect.objectContaining({ earnsFor: '2027-01-01' }), {}))
  })

  it('draws what was said at once, and saves nothing until Save', async () => {
    const p = show({ onTalk: vi.fn().mockResolvedValue({ reply: 'Book moved to 7:15.', tomorrow: 'Home all day', earns_for: 'tomorrow', blocks: saved.blocks.map((b) => (b.id === 'book' ? { ...b, start: '19:15' } : b)) }) })
    say('push the book back 15')
    expect(await screen.findByText('Book moved to 7:15.')).toBeInTheDocument()
    expect(screen.getByText('7:15')).toBeInTheDocument()
    expect(screen.getByText('Home all day')).toBeInTheDocument()
    expect(p.onSave).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(p.onSave).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull())
  })

  it('keeps the words and the day when Symphony can’t be reached', async () => {
    show({ onTalk: vi.fn().mockResolvedValue(null) })
    say('swap dinner')
    expect(await screen.findByRole('alert')).toHaveTextContent('unchanged')
    expect(screen.getByLabelText('Tell Symphony what to change')).toHaveValue('swap dinner')
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull()
  })

  it('keeps the draft when a save fails', async () => {
    show({ onSave: vi.fn().mockResolvedValue(false) })
    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    fireEvent.change(screen.getAllByLabelText('What happens')[2], { target: { value: 'Cards' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('didn’t save')
    expect(screen.getByDisplayValue('Cards')).toBeInTheDocument()
  })
})
