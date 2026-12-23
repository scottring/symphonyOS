import { beforeEach, afterEach, it, vi, expect } from 'vitest'
import { render, fireEvent, screen, within, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { PAINTED } from '@/lib/town/places'
import { ALL_LAYERS } from '@/lib/domains'
import type { Task } from '@/types/task'
import { CampusMap, PlaceList } from './CampusMap'
import { campusPlaces } from './places'
import type { CampusActions } from './TaskPanel'

beforeEach(() => {
  vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (this: HTMLDialogElement) {
    this.open = true
  })
  vi.spyOn(HTMLDialogElement.prototype, 'close').mockImplementation(function (this: HTMLDialogElement) {
    this.open = false
  })
})
afterEach(() => vi.restoreAllMocks())

const now = new Date(2026, 11, 23)
const task = {
  id: 'test',
  context: 'personal',
  title: 'Monitor',
  place: 'elec',
  userId: 'one',
  dueOn: now,
  notes: 'Compare options',
} as Task
function Path() {
  const loc = useLocation()
  return <output>{loc.pathname + loc.search}</output>
}
function setup(path = '/campus', tasks: Task[] = [task]) {
  const places = campusPlaces(PAINTED, tasks, 'one', ALL_LAYERS, now)
  const actions = {
    tasks,
    layers: ALL_LAYERS,
    familyMembers: [],
    addTask: vi.fn(async (...args: Parameters<CampusActions['addTask']>) => args[4]?.id),
    completeTask: vi.fn().mockResolvedValue(true),
    toggleTask: vi.fn().mockResolvedValue(true),
    updateTask: vi.fn().mockResolvedValue(true),
    addSubtask: vi.fn().mockResolvedValue('step'),
  } satisfies CampusActions
  render(
    <MemoryRouter initialEntries={[path]}>
      <Path />
      {path.startsWith('/travel') ? (
        <PlaceList place={places.find((p) => p.id === 'station')!} places={places} actions={actions} />
      ) : (
        <CampusMap places={places} actions={actions} now={now} status="" />
      )}
    </MemoryRouter>,
  )
  return actions
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const add = () => within(screen.getByRole('dialog', { name: 'Add task' }))
it.each(PAINTED.map((b) => b.id))('offers capture in empty %s without leaving it', async (id) => {
  const actions = setup(id === 'station' ? '/travel' : '/campus?place=' + id, [])
  click('Add task')
  fireEvent.change(add().getByLabelText('Task'), { target: { value: 'Test new' } })
  fireEvent.click(add().getByRole('button', { name: 'Add task' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add task' })).toBeNull())
  expect(actions.addTask).toHaveBeenCalledWith(
    'Test new',
    undefined,
    undefined,
    undefined,
    expect.objectContaining({ place: id, bucket: 'someday', context: id === 'stacks' ? 'work' : 'personal' }),
  )
})
it('keeps the draft and reuses its ID after a failed save', async () => {
  const actions = setup('/campus?place=shops')
  actions.addTask.mockResolvedValueOnce(undefined)
  click('Add task')
  fireEvent.change(add().getByLabelText('Task'), { target: { value: 'New cable' } })
  fireEvent.change(add().getByLabelText('Room'), { target: { value: 'elec' } })
  fireEvent.change(add().getByLabelText('Scheduled day'), { target: { value: '2026-12-26' } })
  const save = () => fireEvent.click(add().getByRole('button', { name: 'Add task' }))
  save()
  await screen.findByRole('alert')
  expect(add().getByDisplayValue('New cable')).toBeTruthy()
  save()
  await waitFor(() => expect(actions.addTask).toHaveBeenCalledTimes(2))
  expect(actions.addTask.mock.calls[1]).toEqual([
    'New cable',
    undefined,
    undefined,
    new Date(2026, 11, 26),
    expect.objectContaining({ place: 'elec', id: actions.addTask.mock.calls[0][4]?.id }),
  ])
})
it('keeps a search → building → detail → edit round trip on Campus and patches only changes', async () => {
  const actions = setup()
  click('Find a place or task')
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Monitor' } })
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Shops/ }))
  fireEvent.click(screen.getByText('Monitor'))
  expect(screen.getByText('Compare options')).toBeTruthy()
  expect(screen.getByText(/Due Wed/)).toBeTruthy()
  expect(screen.getByText('/campus?place=shops&task=test')).toBeTruthy()
  click('Edit')
  fireEvent.change(screen.getByLabelText('Task'), { target: { value: 'Revised' } })
  click('Save changes')
  await screen.findByText('/campus?place=shops')
  expect(actions.updateTask.mock.calls[0]).toEqual(['test', { title: 'Revised' }])
  click('Close')
  expect(await screen.findByDisplayValue('Monitor')).toBeTruthy()
})
it('never opens an out-of-scope task by URL', () => {
  setup('/campus?place=shops&task=test', [{ ...task, userId: 'other' }])
  expect(screen.queryByText('Monitor')).toBeNull()
  expect(screen.queryByText('Compare options')).toBeNull()
  expect(screen.queryByText('Mark done')).toBeNull()
})
it('completes and offers to reopen a Travel task in place', async () => {
  const actions = setup('/travel', [{ ...task, place: 'pack' }])
  fireEvent.click(screen.getByText('Monitor'))
  click('Mark done')
  await screen.findByText('Reopen')
  expect(actions.completeTask).toHaveBeenCalledWith('test')
  expect(screen.getByText('/travel')).toBeTruthy()
})

it('edits a deadline without scheduling the task or overwriting other fields', async () => {
  const actions = setup('/campus?place=shops&task=test')
  click('Edit')
  fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2026-12-27' } })
  click('Save changes')
  await screen.findByText('/campus?place=shops')
  expect(actions.updateTask.mock.calls[0]).toEqual(['test', { dueOn: new Date(2026, 11, 27) }])
})

it('keeps a failed edit open with its steps and notes intact', async () => {
  const actions = setup('/campus?place=shops&task=test')
  actions.updateTask.mockResolvedValueOnce(false)
  click('Edit')
  fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'More detail' } })
  click('Save changes')
  await screen.findByRole('alert')
  expect(screen.getByDisplayValue('More detail')).toBeTruthy()
  expect(actions.updateTask.mock.calls[0]).toEqual(['test', { notes: 'More detail' }])
})

it('checks off a step separately and requires confirmation to finish outstanding steps', async () => {
  const actions = setup('/campus?place=shops&task=test', [
    { ...task, subtasks: [{ ...task, id: 'child', title: 'Measure' }] },
  ])
  fireEvent.click(screen.getByRole('checkbox', { name: 'Measure' }))
  await waitFor(() => expect(actions.toggleTask).toHaveBeenCalledWith('child'))
  click('Mark done')
  expect(actions.completeTask).not.toHaveBeenCalled()
  click('Complete all')
  await screen.findByText('Reopen')
  expect(actions.completeTask).toHaveBeenCalledWith('test')
})
