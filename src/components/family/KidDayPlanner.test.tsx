import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
  const p = { onDay: vi.fn(), onSave: vi.fn().mockResolvedValue(true), onMark: vi.fn().mockResolvedValue(true), onPlanning: vi.fn(), ...over }
  render(<KidDayPlanner name="Liam" room="kroom" today="2026-12-31" now={NOW} day="2026-12-31" saved={saved} last={null} elsewhere={() => 0} {...p} />)
  return p
}
const early = () => fireEvent.click(screen.getByText('Earlier today'))

describe('KidDayPlanner', () => {
  it('marks an hour in one tap, only once it has started', async () => {
    const p = show()
    early()
    fireEvent.click(within(screen.getByRole('group', { name: 'Minutes for Throw the ball' })).getByRole('button', { name: /^20/ }))
    await waitFor(() => expect(p.onMark).toHaveBeenCalledWith('ball', 20))
    expect(screen.queryByRole('group', { name: 'Minutes for Book' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Minutes for Bed' })).toBeNull()
  })

  it('a second tap on the same number takes a mis-tap back', async () => {
    const p = show({ saved: { ...saved, marks: { ball: 20 } } })
    early()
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

  it('opens on now, with what is over and still to mark one tap away', () => {
    show()
    expect(screen.getByText('1 to mark')).toBeInTheDocument()
    expect(screen.getByText('Throw the ball').closest('details')).not.toHaveAttribute('open')
    expect(screen.getByText('Dinner').closest('details')).toBeNull()
  })

  it('says when something waits for Save, and can’t be changed while Symphony answers', () => {
    const p = show()
    expect(p.onPlanning).toHaveBeenLastCalledWith(false)
    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    expect(p.onPlanning).toHaveBeenLastCalledWith(true)
    cleanup(); show({ locked: true })
    expect(screen.getByRole('button', { name: 'Change' })).toBeDisabled()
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
