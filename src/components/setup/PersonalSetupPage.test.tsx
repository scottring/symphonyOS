import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { emptySetup } from '@/lib/personalSetup'

const lib = vi.hoisted(() => ({ load: vi.fn(), already: vi.fn(), save: vi.fn(), clear: vi.fn(), finish: vi.fn(), people: vi.fn() }))
vi.mock('@/lib/personalSetup', async (real) => ({ ...(await real<object>()), loadPersonalSetup: lib.load, loadAlready: lib.already, savePersonalSetup: lib.save, clearPreps: lib.clear, finishSetupRequest: lib.finish }))
vi.mock('@/hooks/useGoogleCalendar', () => ({ useGoogleCalendar: () => ({ isConnected: false, connect: vi.fn() }) }))
vi.mock('@/hooks/useFamilyMembers', () => ({ useFamilyMembers: () => ({ currentUserId: 'u1', getCurrentUserMember: () => ({ id: 'm1' }) }) }))
vi.mock('@/hooks/useAssigneeFilter', () => ({ useAssigneeFilter: () => [[], lib.people] }))
import { PersonalSetupPage } from './PersonalSetupPage'

const open = (at = '/setup/you') => render(<MemoryRouter initialEntries={[at]}><PersonalSetupPage userId="u1" /></MemoryRouter>)
beforeEach(() => { vi.clearAllMocks(); lib.load.mockResolvedValue(emptySetup()); lib.already.mockResolvedValue({ notes: false, prepared: false }); lib.save.mockResolvedValue(undefined) })

it('walks the four gaps, saving each, and finishes the request at the end', async () => {
  open()
  fireEvent.click(await screen.findByRole('button', { name: /Start/ }))
  fireEvent.change(screen.getByLabelText(/How does your work week go/), { target: { value: 'On call this week' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
  await screen.findByRole('heading', { name: 'Your calendar' })
  expect(lib.save).toHaveBeenLastCalledWith('u1', expect.objectContaining({ about: { work: 'On call this week' }, prepOn: false }))
  fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
  fireEvent.click(await screen.findByRole('button', { name: /Just what’s mine/ }))
  await screen.findByRole('heading', { name: 'Your day, prepared' })
  expect(lib.people).toHaveBeenCalledWith(['m1', 'unassigned'])
  expect(lib.finish).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Yes, prepare my day' }))
  await waitFor(() => expect(lib.finish).toHaveBeenCalledWith('u1'))
  expect(lib.save).toHaveBeenLastCalledWith('u1', expect.objectContaining({ prepOn: true, finishedAt: expect.any(String) }))
})
it('keeps what was written when a save fails', async () => {
  lib.save.mockRejectedValueOnce(new Error('offline'))
  open('/setup/you?part=about')
  fireEvent.change(await screen.findByLabelText(/stop keeping in your head/), { target: { value: 'Birthdays' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('still here')
  expect(screen.getByLabelText(/stop keeping in your head/)).toHaveValue('Birthdays')
})
it('turning the prep off removes the prepared days', async () => {
  lib.load.mockResolvedValue({ ...emptySetup(), prepOn: true, steps: { prep: 'done' } })
  open('/setup/you?part=prep')
  fireEvent.click(await screen.findByRole('button', { name: 'Turn it off' }))
  await waitFor(() => expect(lib.clear).toHaveBeenCalledWith('u1'))
})
