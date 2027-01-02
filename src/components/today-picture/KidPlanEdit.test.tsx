import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { KidPlanEdit } from './KidPlanEdit'
import type { KidSave } from '@/lib/today/liveKids'

const day = '2027-01-05', now = new Date(2027, 0, 5, 10, 30)
const setup = (went: KidSave, drafting = false) => {
  const save = vi.fn(async () => went), onDone = vi.fn()
  render(<KidPlanEdit kid={{ id: 'm', name: 'Mia', room: 'eroom', save }} ymd={day} today={day} now={now} drafting={drafting} onDirty={vi.fn()} onDone={onDone} />)
  return { save, onDone }
}
describe('KidPlanEdit', () => {
  it('starts a plan from a saved shape, leaving out what is over', async () => {
    const { save, onDone } = setup('saved')
    await userEvent.click(screen.getByRole('button', { name: /A day at home/ }))
    expect(screen.queryByText('9:00')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ earnsFor: day, marks: {} }), null)
    expect(onDone).toHaveBeenCalledWith('Mia’s plan is saved.')
  })
  it('opens the part that still needs words, and says when someone else changed it', async () => {
    const { save, onDone } = setup('changed')
    await userEvent.click(screen.getByRole('button', { name: /^Empty/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Say what happens in every part.')
    expect(save).not.toHaveBeenCalled()
    await userEvent.type(screen.getByLabelText('What happens'), 'Reading')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Someone changed or marked this plan')
    expect(onDone).not.toHaveBeenCalled()
  })
  it('waits for Symphony’s draft to be kept or undone', () => {
    setup('saved', true)
    expect(screen.getByText(/Press Keep it or Undo first/)).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
