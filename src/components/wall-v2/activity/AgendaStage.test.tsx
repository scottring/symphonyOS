import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { AgendaStage, AgendaViews } from './AgendaStage'
import type { AgendaDay, AgendaRow } from '@/lib/wall/wallAgenda'
import type { FamilyMember } from '@/types/family'

const members = [{ id: 'sk', name: 'Scott' }] as unknown as FamilyMember[]
const row = (id: string, kind: AgendaRow['kind'], title: string, o: Partial<AgendaRow> = {}): AgendaRow =>
  ({ id, kind, time: '9a', title, sub: null, owners: [], done: false, past: false, checkable: kind !== 'event', on: new Date(2026, 9, 14), ...o })
const today: AgendaDay = {
  key: 't', date: new Date(2026, 9, 14), label: 'Today, Oct 14', isToday: true, allDay: ['Grandma visiting'],
  timed: [row('event-swim', 'event', 'Swim'), row('task-mow', 'task', 'Mow', { owners: ['sk'] })],
  anytime: [row('routine-plants', 'routine', 'Water the plants', { time: null }), row('task-bat', 'task', 'Buy batteries', { time: null, done: true })],
}
const sat: AgendaDay = {
  key: 's', date: new Date(2026, 9, 17), label: 'Saturday, Oct 17', isToday: false, allDay: [], timed: [row('routine-pizza', 'routine', 'Pizza night')],
  anytime: [row('task-gift', 'task', 'Wrap the present', { time: null }), row('task-old', 'task', 'Already wrapped', { time: null, done: true })],
}

function setup(view: 'today' | 'weekend' = 'today', sometime: AgendaRow[] = []) {
  const onSetDone = vi.fn()
  render(<AgendaStage view={view} days={{ today: [today], weekend: [sat] }} sometime={sometime} members={members} onSetDone={onSetDone} onTapRow={vi.fn()} />)
  return { onSetDone }
}

describe('AgendaStage', () => {
  it('shows all of today, a check on each task and routine, none on an event', () => {
    setup()
    expect(screen.getByText('Grandma visiting')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark Mow done' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark Water the plants done' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mark Swim/ })).toBeNull()
  })

  it('folds done things to one line that opens them, to untick one', () => {
    setup()
    expect(screen.queryByText('Buy batteries')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Done · 1/ }))
    expect(screen.getByRole('button', { name: 'Mark Buy batteries not done' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('is two columns; the weekend’s unfinished anytime things sit under today’s', () => {
    setup()
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['On the clock', 'Anytime today'])
    const soon = screen.getByRole('region', { name: 'Anytime today' })
    expect(soon).toHaveTextContent('Anytime · Saturday, Oct 17')
    expect(soon).toHaveTextContent('Wrap the present')
    expect(soon).not.toHaveTextContent('Already wrapped')
    expect(screen.queryByText('Pizza night')).toBeNull()
  })

  it('ticks a row off and back on', () => {
    const { onSetDone } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Mark Mow done' }))
    expect(onSetDone).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'task-mow' }), true)
    fireEvent.click(screen.getByRole('button', { name: 'Mark Mow not done' }))
    expect(onSetDone).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'task-mow' }), false)
  })

  it('Today · This weekend switch the view', () => {
    const onView = vi.fn()
    render(<AgendaViews view="today" onView={onView} />)
    expect(screen.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'This weekend' }))
    expect(onView).toHaveBeenCalledWith('weekend')
  })

  it('weekend view: a routine on Saturday has its check', () => {
    setup('weekend')
    expect(screen.getByRole('region', { name: 'Saturday, Oct 17' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark Pizza night done' })).toBeInTheDocument()
  })

  // Scott, 2026-10-21: "make it match the main app" — Saturday, Sunday and
  // Sometime this weekend, as the Week page has them.
  it('weekend view: Sometime this weekend is its own column after the days, ticked like any row', () => {
    const { onSetDone } = setup('weekend', [row('task-garage', 'task', 'Clean out the garage', { time: null })])
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['Saturday, Oct 17', 'Sometime this weekend'])
    expect(screen.getByRole('region', { name: 'Sometime this weekend' })).toHaveTextContent('once for the weekend')
    fireEvent.click(screen.getByRole('button', { name: 'Mark Clean out the garage done' }))
    expect(onSetDone).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'task-garage' }), true)
  })

  it('weekend view with nothing waiting says so', () => {
    setup('weekend')
    expect(screen.getByRole('region', { name: 'Sometime this weekend' })).toHaveTextContent('Nothing waiting for the weekend.')
  })

  it('today view: what is still waiting for the weekend sits under today’s, with its dates', () => {
    setup('today', [row('task-garage', 'task', 'Clean out the garage', { time: null }), row('task-old2', 'task', 'Done already', { time: null, done: true })])
    const anytime = screen.getByRole('region', { name: 'Anytime today' })
    expect(anytime).toHaveTextContent('Sometime this weekend · Oct 17')
    expect(anytime).toHaveTextContent('Clean out the garage')
    expect(anytime).not.toHaveTextContent('Done already')
  })

  it('steps through the week the wall holds, and the date goes back to today', () => {
    const mon: AgendaDay = {
      key: 'm', date: new Date(2026, 9, 15), label: 'Thursday, Oct 15', isToday: false, allDay: [],
      timed: [row('event-dentist', 'event', 'Dentist')], anytime: [row('task-call', 'task', 'Call plumber', { time: null, on: new Date(2026, 9, 15) })],
    }
    const onSetDone = vi.fn()
    render(<AgendaStage view="today" days={{ today: [today], weekend: [sat] }} week={[today, mon]} members={members} onSetDone={onSetDone} onTapRow={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Previous day' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }))
    expect(screen.getByText('Thursday, Oct 15')).toBeInTheDocument()
    expect(screen.getByText('Dentist')).toBeInTheDocument()
    expect(screen.queryByText('Swim')).toBeNull()
    expect(screen.queryByText('Wrap the present')).toBeNull()
    expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Mark Call plumber done' }))
    expect(onSetDone).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'task-call' }), true)
    fireEvent.click(screen.getByRole('button', { name: /Back to today/ }))
    expect(screen.getByText('Swim')).toBeInTheDocument()
  })

  it('has no day arrows on the weekend view unless it can step past it', () => {
    render(<AgendaStage view="weekend" days={{ today: [today], weekend: [sat] }} week={[today, sat]} members={members} onSetDone={vi.fn()} onTapRow={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Next day' })).toBeNull()
  })

  it('opens on a later day when asked (Home\'s Tomorrow ›)', () => {
    const wed: AgendaDay = { key: 'w', date: new Date(2026, 9, 15), label: 'Thursday, Oct 15', isToday: false, allDay: [], timed: [row('event-dentist', 'event', 'Dentist')], anytime: [] }
    render(<AgendaStage view="today" initialOffset={1} days={{ today: [today], weekend: [sat] }} week={[today, wed]} members={members} onSetDone={vi.fn()} onTapRow={vi.fn()} />)
    expect(screen.getByText('Dentist')).toBeInTheDocument()
    expect(screen.queryByText('Swim')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(screen.getByText('Swim')).toBeInTheDocument()
  })

  it('steps from This weekend to the first day after it', () => {
    const sun: AgendaDay = { ...sat, key: 'u', date: new Date(2026, 9, 18), label: 'Sunday, Oct 18', isToday: true }
    const mon: AgendaDay = { key: 'm', date: new Date(2026, 9, 19), label: 'Monday, Oct 19', isToday: false, allDay: [], timed: [], anytime: [] }
    const onStep = vi.fn()
    render(<AgendaStage view="weekend" days={{ today: [sun], weekend: [sat, sun] }} week={[sun, mon]} onStepPastWeekend={onStep} members={members} onSetDone={vi.fn()} onTapRow={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Previous day' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }))
    expect(onStep).toHaveBeenCalledWith(1)
  })
})
