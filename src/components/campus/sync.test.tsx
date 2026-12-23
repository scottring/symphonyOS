import { it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Travel } from './Travel'
import { type Trip, tripKey } from './itinerary'
import { markerKey, reconcile, type AccountTrips, type Snapshot } from './tripSync'

const plan: Trip = {
  format: 'symphony-trip-1',
  first: '2026-12-25',
  last: '2026-12-25',
  title: 'Family break',
  when: '2026-12-01T01:00:00Z',
  hotel: '',
  list: [{ id: '1', title: 'Hat', details: '', group: 'Packing', done: false }],
  schedule: [],
}
const base = { revision: 'a', stamp: plan.when }
const local = { ...plan, when: '2026-12-02T01:00:00Z' }
const newer = { revision: 'b', plan: { ...plan, title: 'Changed remotely', when: '2026-12-03T01:00:00Z' } }
beforeEach(() => localStorage.clear())
it('only pushes a dirty copy when the server version is unchanged', () => {
  expect(reconcile(local, base, newer)).toBe('conflict')
  expect(reconcile(plan, base, newer)).toBe('pull')
  expect(reconcile(local, base, { revision: 'a', plan })).toBe('push')
  expect(reconcile(local, null, null)).toBe('offer')
  expect(reconcile(local, null, newer)).toBe('conflict')
  expect(reconcile(plan, base, { revision: 'b', plan: null })).toBe('pull')
  expect(reconcile(local, base, { revision: 'b', plan: null })).toBe('conflict')
  expect(reconcile(null, base, newer)).toBe('pull')
  expect(reconcile(null, { ...base, removing: true }, newer)).toBe('conflict')
})
function open(store: AccountTrips) {
  return render(
    <MemoryRouter>
      <Travel store={store} userId="me" />
    </MemoryRouter>,
  )
}
function server(remote: Snapshot | null) {
  return {
    load: vi.fn(async () => remote),
    save: vi.fn(
      async (_id: string, _prev: string | null, next: Trip | null) => (remote = { plan: next, revision: 'v2' }),
    ),
  }
}
it('requires consent for a local plan and syncs subsequent edits', async () => {
  localStorage.setItem(tripKey('me'), JSON.stringify(plan))
  const store = server(null)
  open(store)
  const consent = await screen.findByText(/Sync this trip/)
  expect(store.save).not.toHaveBeenCalled()
  fireEvent.click(consent)
  await screen.findByText(/Synced privately/)
  expect(store.save).toHaveBeenCalledWith('me', null, plan)
  fireEvent.click(screen.getByRole('checkbox', { name: 'Hat' }))
  await waitFor(() => expect(store.save).toHaveBeenCalledTimes(2))
  expect(store.save.mock.calls[1][1]).toBe('v2')
  expect(store.save.mock.calls[1][2]?.list[0].done).toBe(true)
})
it('brings an account plan to an empty device without rewriting it or touching other accounts', async () => {
  localStorage.setItem(tripKey('someone'), 'existing')
  const store = server(newer)
  open(store)
  await screen.findByText('Changed remotely')
  expect(localStorage.getItem(tripKey('someone'))).toBe('existing')
  expect(JSON.parse(localStorage.getItem(tripKey('me'))!)).toEqual(newer.plan)
  expect(store.save).not.toHaveBeenCalled()
})
it('keeps both versions when a stale edit arrives', async () => {
  localStorage.setItem(tripKey('me'), JSON.stringify(local))
  localStorage.setItem(markerKey('me'), JSON.stringify(base))
  const store = server(newer)
  open(store)
  await screen.findByText(/Two versions/)
  expect(store.save).not.toHaveBeenCalled()
  expect(localStorage.getItem(tripKey('me'))).toBe(JSON.stringify(local))
  fireEvent.click(screen.getByText(/Use account version/))
  await screen.findByText('Changed remotely')
  expect(store.save).not.toHaveBeenCalled()
})
it('does not claim sync on a failed save', async () => {
  localStorage.setItem(tripKey('me'), JSON.stringify(local))
  localStorage.setItem(markerKey('me'), JSON.stringify(base))
  const store = server({ revision: 'a', plan })
  store.save.mockRejectedValueOnce(new Error('offline'))
  open(store)
  await screen.findByText(/Can’t verify sync/)
  expect(localStorage.getItem(tripKey('me'))).toBe(JSON.stringify(local))
  expect(screen.queryByText(/Synced privately/)).toBeNull()
})
it('serializes rapid packing edits against the last acknowledged version', async () => {
  localStorage.setItem(tripKey('me'), JSON.stringify(plan))
  localStorage.setItem(markerKey('me'), JSON.stringify(base))
  let row: Snapshot = { plan, revision: 'a' }
  let release!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  const store = {
    load: async () => row,
    save: vi.fn(async (_user: string, version: string | null, next: Trip | null) => {
      await hold
      if (version !== row.revision) throw Error('stale')
      row = { revision: version + 'x', plan: next }
      return row
    }),
  }
  open(store)
  await screen.findByText(/Synced privately/)
  const hat = screen.getByRole('checkbox', { name: 'Hat' })
  fireEvent.click(hat)
  await waitFor(() => expect(store.save).toHaveBeenCalledTimes(1))
  fireEvent.click(hat)
  release()
  await waitFor(() => expect(store.save).toHaveBeenCalledTimes(2))
  expect(store.save.mock.calls[1][1]).toBe('ax')
  expect(row.plan?.list[0].done).toBe(false)
  await screen.findByText(/Synced privately/)
})
