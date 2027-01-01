import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@/test/test-utils'
import { LaterPage } from './LaterPage'
import { createMockTask } from '@/test/mocks/factories'

// One list of everything that isn't today or this week (2026-12-16). Someday
// was once a one-way door (walkthrough, 2026-09-20): what is put here is found here.
const hook = vi.hoisted(() => ({
  tasks: [] as unknown[], error: null as string | null, refetch: vi.fn(async () => {}),
  toggleTask: vi.fn(), updateTask: vi.fn(async () => {}), deleteTask: vi.fn(async () => {}),
  pushTask: vi.fn(async () => {}), updateTasksBulk: vi.fn(async () => {}),
}))
vi.mock('@/hooks/useSupabaseTasks', () => ({
  useSupabaseTasks: () => ({ loading: false, ...hook }),
}))

const picked = vi.hoisted(() => ({ setSelection: vi.fn() }))
vi.mock('@/shell/providers/SelectionProvider', () => ({ useSelection: () => ({ selection: null, clearSelection: vi.fn(), ...picked }) }))

describe('LaterPage', () => {
  beforeEach(() => {
    hook.pushTask.mockClear(); hook.deleteTask.mockClear(); hook.toggleTask.mockClear()
    hook.tasks = [
      createMockTask({ id: 's1', title: 'Learn the cello', bucket: 'someday', context: 'personal' }),
      createMockTask({ id: 's2', title: 'Repaint the shed', bucket: 'someday', context: 'family', completed: true }),
      createMockTask({ id: 'w1', title: 'Call the plumber', bucket: 'week', context: 'family' }),
    ]
  })

  it('lists what is not today or this week, open rows only', () => {
    render(<LaterPage />)
    expect(screen.getByRole('heading', { name: 'Later' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Later, no date' })).getByText('Learn the cello')).toBeInTheDocument()
    expect(screen.queryByText('Repaint the shed')).not.toBeInTheDocument()
    expect(screen.queryByText('Call the plumber')).not.toBeInTheDocument()
  })

  it('gathers old month and season rows, goals and far dates in one place, and finds them by name', () => {
    const far = new Date(); far.setDate(far.getDate() + 40)
    hook.tasks = [
      createMockTask({ id: 'm1', title: 'Paint the porch', bucket: 'month', context: 'family' }),
      createMockTask({ id: 'q1', title: 'Plan winter vacation', bucket: 'quarter', isGoal: true, context: 'family' }),
      createMockTask({ id: 'd1', title: 'Renew the passport', bucket: 'timed', scheduledFor: far, context: 'family' }),
      createMockTask({ id: 'i1', title: 'Ask about the gutter', bucket: 'inbox', context: 'family' }),
    ]
    render(<LaterPage />)
    expect(within(screen.getByRole('region', { name: 'On a date' })).getByText('Renew the passport')).toBeInTheDocument()
    // Nobody has said when for any of these: not the same as putting them in Later.
    const rest = within(screen.getByRole('region', { name: 'Not decided yet' }))
    expect(rest.getByText('Ask about the gutter')).toBeInTheDocument()
    expect(rest.getByText('Paint the porch')).toBeInTheDocument()
    expect(rest.getByText('Plan winter vacation')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find something in Later' }), { target: { value: 'porch' } })
    expect(screen.getByText('Paint the porch')).toBeInTheDocument()
    expect(screen.queryByText('Renew the passport')).not.toBeInTheDocument()
  })

  it('opens a task from its title', () => {
    render(<LaterPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Learn the cello' }))
    expect(picked.setSelection).toHaveBeenCalledWith({ kind: 'task', id: 's1' })
  })

  it('follows the people filter', () => {
    localStorage.setItem('symphony-assignee-filter-v2', JSON.stringify(['iris']))
    try {
      hook.tasks = [...hook.tasks, createMockTask({ id: 'x1', title: 'Order seeds', bucket: 'someday', context: 'family', assignedTo: 'iris' })]
      render(<LaterPage />)
      expect(screen.getByText('Order seeds')).toBeInTheDocument()
      expect(screen.queryByText('Learn the cello')).not.toBeInTheDocument()
    } finally { localStorage.removeItem('symphony-assignee-filter-v2') }
  })

  // Let go means not ever (Scott, 2026-11-04): it is kept, but never shown here.
  it('leaves out what was let go', () => {
    hook.tasks = [...hook.tasks, createMockTask({ id: 'g1', title: 'Plan winter vacation', bucket: 'someday', context: 'personal', dismissedAt: new Date(2026, 10, 4) })]
    render(<LaterPage />)
    expect(screen.getByText('Learn the cello')).toBeInTheDocument()
    expect(screen.queryByText('Plan winter vacation')).not.toBeInTheDocument()
  })

  it('pulls a row back onto today through the same verdict handlers as the review', async () => {
    render(<LaterPage />)
    fireEvent.click(screen.getByRole('button', { name: /^Do today/ }))
    await vi.waitFor(() => expect(hook.pushTask).toHaveBeenCalledWith('s1', expect.any(Date)))
  })

  it('says so when nothing is set aside', () => {
    hook.tasks = []
    render(<LaterPage />)
    expect(screen.getByText('Nothing for later.')).toBeInTheDocument()
  })

  it('distinguishes a filtered-empty view from an empty shelf and offers the way out', () => {
    localStorage.setItem('symphony-layers', JSON.stringify(['work']))
    try {
      render(<LaterPage />)
      expect(screen.queryByText('Nothing for later.')).not.toBeInTheDocument()
      expect(screen.getByText(/Nothing for later in the areas you're viewing/)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Show all domains' }))
      expect(screen.getByText('Learn the cello')).toBeInTheDocument()
    } finally {
      localStorage.removeItem('symphony-layers')
    }
  })

  it('a one-tap delete waits out an Undo window, and Undo keeps the task', async () => {
    render(<LaterPage />)
    fireEvent.click(within(screen.getByText('Learn the cello').closest('li')!).getByRole('button', { name: /More/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete "Learn the cello"' }))
    expect(screen.queryByText('Learn the cello')).not.toBeInTheDocument()
    expect(hook.deleteTask).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Undo/ }))
    expect(screen.getByText('Learn the cello')).toBeInTheDocument()
    expect(hook.deleteTask).not.toHaveBeenCalled()
  })

  it('deletes for real once the Undo toast is dismissed', () => {
    render(<LaterPage />)
    fireEvent.click(within(screen.getByText('Learn the cello').closest('li')!).getByRole('button', { name: /More/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete "Learn the cello"' }))
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(hook.deleteTask).toHaveBeenCalledWith('s1')
  })

  // A failed read drew "Nothing for later." — as if the shelf were empty.
  describe('a failed load', () => {
    afterEach(() => { hook.error = null; hook.refetch.mockClear() })

    it('says Later didn’t load, and Try again calls the tasks refetch', () => {
      hook.tasks = []
      hook.error = 'Failed to fetch'
      render(<LaterPage />)
      expect(screen.getByRole('alert')).toHaveTextContent('Later didn’t load.')
      expect(screen.queryByText('Nothing for later.')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      expect(hook.refetch).toHaveBeenCalledOnce()
    })

    it('a write error with rows on screen leaves the list alone', () => {
      hook.error = 'update failed'
      render(<LaterPage />)
      expect(screen.getByText('Learn the cello')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })
})
