import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LiveDaySample from './LiveDaySample'
import { liveDayAt } from '@/contexts/LiveTalkContext'

vi.mock('@/hooks/useTranscription', () => ({ useTranscription: () => ({ isSupported: false, isTranscribing: false, transcript: [], startTranscription: () => {}, stopTranscription: () => {} }) }))

const say = async (text: string, reply: RegExp) => {
  fireEvent.change(screen.getByLabelText('Talk to Symphony'), { target: { value: text } })
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText(reply, undefined, { timeout: 3000 })
}
const row = (title: string) => within(screen.getByLabelText('The day')).getByText(title).closest('li')!

describe('LiveDay', () => {
  it('redraws as they talk, steps back one change, and saves only when told', async () => {
    render(<LiveDaySample />)
    expect(screen.getByRole('status')).toHaveTextContent('As planned now')
    expect(screen.queryByRole('button', { name: 'Save the day' })).toBeNull()
    expect(row('Leave for school pickup')).toHaveTextContent('Overlaps Skating lessons')

    await say('I will get them early', /Pickup moves/)
    expect(row('Leave for school pickup')).toHaveTextContent('Moved from 5:15 PM')
    expect(screen.getByRole('status')).toHaveTextContent('Not saved yet')

    await say('An hour of guitar', /open after boxing/)
    await say('After lunch', /Moved to 12:45/)
    expect(row('Guitar')).toHaveTextContent('Moved from 11:00 AM')

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(row('Guitar')).toHaveTextContent('11:00 AM')
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.queryByText('Guitar')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Save the day' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'))
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled()
  })

  it('Start over puts the day back as planned', async () => {
    render(<LiveDaySample />)
    await say('I will get them early', /Pickup moves/)
    await userEvent.click(screen.getByRole('button', { name: 'Start over' }))
    expect(screen.getByRole('status')).toHaveTextContent('As planned now')
    expect(row('Leave for school pickup')).toHaveTextContent('5:15 PM')
  })
})

describe('liveDayAt', () => {
  it('is on only at Today with live=1', () => {
    expect(liveDayAt('/today', '?live=1', '2027-01-04')).toBe('2027-01-04')
    expect(liveDayAt('/today', '?live=1&date=2027-01-05', '2027-01-04')).toBe('2027-01-05')
    expect(liveDayAt('/today', '', '2027-01-04')).toBeNull()
    expect(liveDayAt('/week', '?live=1', '2027-01-04')).toBeNull()
  })
})
