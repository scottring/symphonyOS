import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { KidDeal } from '@/lib/kids/kidDeals'
import { DealsDue } from './KidDayPage'
import { KidDeals, type KidDealsProps } from './KidDeals'
import { KidHistory } from './KidHistory'

const TODAY = '2027-01-02'
const open: KidDeal = { id: 'd', day: TODAY, title: 'Up late', promises: ['I stay in bed.'], alwaysOk: 'I can get help.', worth: 20, earnsFor: '2027-01-03', agreed: false, outcome: null, wordsAt: 'w' }
function show(over: Partial<KidDealsProps> = {}) {
  const yes = () => vi.fn().mockResolvedValue(true)
  const p = { onSave: yes(), onAgree: yes(), onClose: yes(), onRemove: yes(), onTalk: vi.fn(), ...over }
  render(<KidDeals name="Liam" today={TODAY} deals={[open]} {...p} />)
  return p
}
const say = (words: string) => { fireEvent.change(screen.getByLabelText('Tell Symphony the deal'), { target: { value: words } }); fireEvent.click(screen.getByRole('button', { name: 'Send' })) }

describe('KidDeals', () => {
  it('says how it went in one tap', async () => {
    const p = show({ deals: [{ ...open, agreed: true }] })
    fireEvent.click(screen.getByRole('button', { name: /^With help/ }))
    await waitFor(() => expect(p.onClose).toHaveBeenCalledWith('d', 'help'))
  })
  it('a ready-made deal goes to the tablet only on Send', async () => {
    const p = show({ deals: [] })
    fireEvent.click(screen.getByRole('button', { name: /Staying up late/ }))
    expect(p.onSave).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Send to Liam’s tablet' }))
    await waitFor(() => expect(p.onSave).toHaveBeenCalledWith(expect.objectContaining({ id: null, day: TODAY, earnsFor: '2027-01-03' })))
  })
  it('draws what was said, and keeps the words when it can’t', async () => {
    const onTalk = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ reply: 'Here it is.', title: 'New Year’s', promises: ['I stay in bed.'], always_ok: 'Get help', worth: 20, when: 'today', minutes_for: 'day_after' })
    const p = show({ deals: [], onTalk })
    say('up until midnight')
    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing has changed')
    expect(screen.getByLabelText('Tell Symphony the deal')).toHaveValue('up until midnight')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByDisplayValue('New Year’s')).toBeInTheDocument()
    expect(p.onSave).not.toHaveBeenCalled()
  })
  it('removing asks first', async () => {
    const p = show()
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(p.onRemove).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(p.onRemove).toHaveBeenCalledWith('d'))
  })
  it('last night’s open deal is asked about first', async () => {
    const onClose = vi.fn().mockResolvedValue(true)
    render(<DealsDue deals={[{ ...open, day: '2027-01-01' }, open]} today={TODAY} onClose={onClose} />)
    expect(screen.getAllByRole('region')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /^Did it/ }))
    await waitFor(() => expect(onClose).toHaveBeenCalledWith('d', 'did'))
  })
})

describe('KidHistory', () => {
  it('shows each day and keeps a note typed while saving fails', async () => {
    const onNote = vi.fn().mockResolvedValue(false)
    render(<KidHistory name="Liam" today={TODAY} patterns={{ well: [], hard: [] }} onNote={onNote} history={[{ day: '2027-01-01', hours: null, deals: [{ ...open, outcome: 'did' }], note: '' }]} />)
    expect(screen.getByText('1 of 1')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Add a note' })[1])
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Slept through' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(onNote).toHaveBeenCalledWith('2027-01-01', 'Slept through')
    expect(screen.getByLabelText('Note')).toHaveValue('Slept through')
  })
})
