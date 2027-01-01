import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ChangeCard } from './ChangeCard'
import type { PendingChangeSet } from '@/contexts/CanvasActivityContext'

const pending = (x: Partial<PendingChangeSet> = {}): PendingChangeSet => ({
  key: 's', title: '2 changes to your week', state: 'proposed', ops: [
    { key: 's:0', op: 'place', taskId: 'a', title: 'Reply to Christian', date: '2026-10-14', time: '09:00' },
    { key: 's:1', op: 'someday', taskId: 'b', title: 'Paper mail' },
  ], ...x,
})

describe('ChangeCard', () => {
  const today = new Date(2026, 9, 14, 8)
  it('lists every change with its kind and where it lands', () => {
    render(<ChangeCard set={pending()} today={today} onApprove={vi.fn()} onDismiss={vi.fn()} />)
    expect(screen.getByRole('region', { name: '2 changes to your week' })).toBeInTheDocument()
    expect(screen.getByText('Reply to Christian')).toBeInTheDocument()
    expect(screen.getByText('→ Today 9:00')).toBeInTheDocument()
    expect(screen.getByText('LATER')).toBeInTheDocument()
    expect(screen.getByText('Nothing is saved until you approve.')).toBeInTheDocument()
  })
  it('one Approve for all of them; Dismiss drops the card', () => {
    const onApprove = vi.fn(), onDismiss = vi.fn()
    render(<ChangeCard set={pending()} today={today} onApprove={onApprove} onDismiss={onDismiss} />)
    fireEvent.click(screen.getByRole('button', { name: 'Approve all 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onApprove).toHaveBeenCalledTimes(1)
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
  it('while saving, Approve is disabled; a failure shows its reason', () => {
    const { rerender } = render(<ChangeCard set={pending({ state: 'saving' })} today={today} onApprove={vi.fn()} onDismiss={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    rerender(<ChangeCard set={pending({ state: 'failed', message: "Couldn't save. Nothing was changed. Try again." })} today={today} onApprove={vi.fn()} onDismiss={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save. Nothing was changed. Try again.")
  })
  it('a revised list updates in place without a banner', () => {
    render(<ChangeCard set={pending({ replaced: true })} today={today} onApprove={vi.fn()} onDismiss={vi.fn()} />)
    expect(screen.queryByText('This replaces the earlier list.')).toBeNull()
  })
})

it.each([['00:00', '12 a.m.'], ['12:00', '12 p.m.'], ['16:00', '4 p.m.'], ['17:30', '5:30 p.m.']])('chat makes %s unambiguous without changing the scheduled value', (time, label) => {
  const today = new Date(2026, 9, 14, 8)
  render(<ChangeCard chat set={pending({ ops: [{ key: 's:0', op: 'add', title: 'Shower', date: '2026-10-14', time }] })} today={today} onApprove={vi.fn()} onDismiss={vi.fn()} />)
  expect(screen.getByText(`Today ${label}`)).toBeInTheDocument()
  expect(screen.getByText('Draft · Not saved')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save 1 change' })).toBeInTheDocument()
})

it('a mixed card groups choice rows under the goal and the choice', () => {
  const today = new Date(2026, 9, 14, 8)
  const choice = { choiceId: 'ch1', choiceTitle: 'Contractor', goalTitle: 'Redo the bathrooms' }
  render(<ChangeCard set={pending({ ops: [
    { key: 's:0', op: 'place', taskId: 'a', title: 'Reply to Christian', date: '2026-10-14', time: '09:00' },
    { key: 's:1', op: 'option_status', title: 'Chesapeake Renovations', ...choice, optionId: 'o1', optionName: 'Chesapeake Renovations', status: 'heard_back' },
    { key: 's:2', op: 'follow_up', title: 'Rob', ...choice, optionId: 'o2', optionName: 'Rob', date: '2026-10-15' },
  ] })} today={today} onApprove={vi.fn()} onDismiss={vi.fn()} />)
  const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
  expect(headings).toEqual(['Redo the bathrooms · Contractor', 'Tasks'])
  const group = screen.getByRole('heading', { name: 'Redo the bathrooms · Contractor' }).parentElement!
  expect(group).toHaveTextContent('STATUS')
  expect(group).toHaveTextContent('→ Heard back')
  expect(group).toHaveTextContent('FOLLOW UP')
})

it('chat leaves a time inside a LOG row\'s summary as written', () => {
  const today = new Date(2026, 9, 14, 8)
  render(<ChangeCard chat set={pending({ ops: [
    { key: 's:0', op: 'event_log', title: 'Scher Remodeling', choiceId: 'ch1', choiceTitle: 'Contractor', goalTitle: 'Redo the bathrooms', optionId: 'o1', optionName: 'Scher Remodeling', logKind: 'call', date: '2026-10-14', time: '09:30', summary: 'Coming Thursday at 10:00' },
    { key: 's:1', op: 'event_plan', title: 'Redo the bathrooms', goalTaskId: 'g1', goalTitle: 'Redo the bathrooms', logKind: 'visit', date: '2026-10-30', time: '10:00', summary: 'Measure' },
  ] })} today={today} onApprove={vi.fn()} onDismiss={vi.fn()} />)
  expect(screen.getByText('“Coming Thursday at 10:00”')).toBeInTheDocument()
  expect(screen.getByText('Scher Remodeling · Phone call · Today 9:30')).toBeInTheDocument()
  expect(screen.getByText('Redo the bathrooms · Home visit · Fri Oct 30, 10:00')).toBeInTheDocument()
  expect(screen.getByText('goes on your calendar')).toBeInTheDocument()
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Redo the bathrooms · Contractor', 'Redo the bathrooms'])
})


describe('ChangeCard: questions on rows', () => {
  const today = new Date(2026, 9, 14, 8)
  const asking = pending({ title: '2 changes', ops: [
    { key: 's:0', op: 'add', title: 'Finish GW application' },
    { key: 's:1', op: 'add', title: "Mia's dentist", question: 'Is this booking the appointment, or going to it?' },
  ] })
  it('shows the question on its own row and Apply counts the rest', () => {
    render(<ChangeCard set={asking} today={today} onApprove={vi.fn()} onDismiss={vi.fn()} />)
    const row = screen.getByText("Mia's dentist").closest('li')!
    expect(row).toHaveTextContent('Is this booking the appointment, or going to it?')
    expect(screen.getByText('Finish GW application').closest('li')).not.toHaveTextContent('booking')
    expect(screen.getByRole('button', { name: 'Apply 1' })).toBeEnabled()
    expect(screen.getByText("Rows with a question aren't saved yet.")).toBeInTheDocument()
    expect(screen.queryByText('Nothing is saved until you approve.')).toBeNull()
  })
  it('in chat the button reads Apply 1 too', () => {
    render(<ChangeCard chat set={asking} today={today} onApprove={vi.fn()} onDismiss={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Apply 1' })).toBeInTheDocument()
    expect(screen.getByText("Rows with a question aren't saved yet.")).toBeInTheDocument()
  })
  it('a card of questions only has nothing to apply', () => {
    render(<ChangeCard set={pending({ ops: [asking.ops[1]] })} today={today} onApprove={vi.fn()} onDismiss={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Apply 0' })).toBeDisabled()
  })
  it('shows what a guided step left out, and a row\'s life area', () => {
    render(<ChangeCard set={pending({ note: 'Left out: “Run a 10k” belongs to another step.', ops: [{ key: 's:0', op: 'add', title: 'Book shoulder follow-up', areaId: 'a1', areaName: 'Health' }] })} today={today} onApprove={vi.fn()} onDismiss={vi.fn()} />)
    expect(screen.getByText('Left out: “Run a 10k” belongs to another step.')).toBeInTheDocument()
    expect(screen.getByText('No day yet · Health')).toBeInTheDocument()
  })
})

it('lays out the kids’ day a part to a line, once for kids doing the same thing', () => {
  const block = { id: 'a', start: '14:45', what: 'Play at Ana’s', goal: 'I take turns.', earns: false }
  const kid = (kidId: string, kidName: string) => ({ kind: 'day' as const, kidId, kidName, owner: 'o', day: '2026-10-14', plan: { blocks: [block], tomorrow: kidName === 'Mia' ? 'Zoo' : '', earnsFor: '2026-10-14', marks: {} } })
  render(<ChangeCard chat set={pending({ ops: [
    { key: 's:0', op: 'kid_day', title: 'Liam’s day, today', kid: kid('l', 'Liam') },
    { key: 's:1', op: 'kid_day', title: 'Mia’s day, today', kid: kid('m', 'Mia') },
    { key: 's:2', op: 'kid_note', title: 'A note about Mia’s day', kid: { kind: 'note', kidId: 'm', kidName: 'Mia', owner: 'o', day: '2026-10-14', note: 'A break helped.' } },
  ] })} today={new Date(2026, 9, 14, 8)} onApprove={vi.fn()} onDismiss={vi.fn()} />)
  expect(screen.getAllByText('Play at Ana’s')).toHaveLength(1)
  expect(screen.getByText('2:45')).toBeInTheDocument()
  expect(screen.getByText('I take turns.')).toBeInTheDocument()
  expect(screen.getByText('Liam and Mia · New')).toBeInTheDocument()
  expect(screen.getByText('The day after: Zoo')).toBeInTheDocument()
  expect(screen.getByText('A break helped.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save 3 changes' })).toBeEnabled()
})
