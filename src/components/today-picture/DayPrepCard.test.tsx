import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { DayPrepCard, type PrepActions } from './DayPrepCard'
import type { DayPrep } from '@/lib/today/dayPrep'

const prep: DayPrep = { day: 'Give Alex a new date.', prepared: null, sections: [
  { name: 'Heads up', lines: ['Leave at 4:40 for skating lessons.'] }, { name: 'Couldn’t check', lines: ['The work calendar.'] }] }
const actions = (over: Partial<PrepActions> = {}): PrepActions => ({ userId: 'u1', ymd: '2027-01-05', items: [{ id: 'event-9', title: 'Skating lessons' }], onOpen: vi.fn(), onTalk: vi.fn(), onAdd: vi.fn(async () => true), ...over })
beforeEach(() => localStorage.clear())
const openCard = () => fireEvent.click(screen.getByRole('button', { name: /Prepared for you/ }))

it('checks a line off, shows the next one when closed, and remembers it', () => {
  const { unmount } = render(<DayPrepCard prep={prep} actions={actions()} />)
  expect(screen.getByText('1 more')).toBeInTheDocument()
  openCard()
  fireEvent.click(screen.getByRole('checkbox', { name: /new date/ }))
  openCard()
  expect(screen.getByText('Leave at 4:40 for skating lessons.')).toBeInTheDocument()
  unmount()
  render(<DayPrepCard prep={prep} open actions={actions()} />)
  expect(screen.getByRole('checkbox', { name: /new date/ })).toBeChecked()
  expect(screen.getAllByRole('checkbox')).toHaveLength(2)
})
it('adds a line to the to-dos once, and says when it did not save', async () => {
  const a = actions({ onAdd: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true) })
  render(<DayPrepCard prep={prep} open actions={a} />)
  fireEvent.click(screen.getByRole('button', { name: 'Give Alex a new date.' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add to to-dos' }))
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Add to to-dos' }))
  expect(await screen.findByText('On your to-dos')).toBeInTheDocument()
  expect(a.onAdd).toHaveBeenLastCalledWith('Give Alex a new date')
  expect(screen.queryByRole('button', { name: 'Add to to-dos' })).toBeNull()
})
it('opens what a line names, and takes a line to the conversation', () => {
  const a = actions()
  render(<DayPrepCard prep={prep} open actions={a} />)
  fireEvent.click(screen.getByRole('button', { name: /^Leave at 4:40/ }))
  expect(screen.queryByRole('button', { name: 'Add to to-dos' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Open it' }))
  expect(a.onOpen).toHaveBeenCalledWith('event-9')
  fireEvent.click(screen.getByRole('button', { name: 'Talk it through' }))
  expect(a.onTalk).toHaveBeenCalledWith('Leave at 4:40 for skating lessons.')
})
