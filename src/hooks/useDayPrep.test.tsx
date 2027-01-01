import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ rows: {} as Record<string, unknown>, invoke: vi.fn() }))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (t: string) => {
      const q: Record<string, unknown> = {}
      for (const k of ['select', 'eq']) q[k] = () => q
      q.limit = () => Promise.resolve({ data: db.rows[t] ?? [], error: null })
      q.maybeSingle = () => Promise.resolve({ data: db.rows[t] ?? null, error: null })
      return q
    },
    functions: { invoke: db.invoke },
  },
}))
import { useDayPrep } from './useDayPrep'

const made = { body: { day: 'Keep tonight light.', sections: [{ name: 'Heads up', lines: ['Pickup and the call overlap.'] }] }, prepared_at: '2027-01-04T12:00:00Z' }
beforeEach(() => { db.rows = {}; db.invoke.mockReset().mockResolvedValue({ data: made, error: null }) })
const later = () => new Promise((r) => setTimeout(r, 30))

it('makes today’s once the calendar is read, and only once', async () => {
  db.rows.personal_setup = { prep_on: true }
  const day = new Date()
  const { result, rerender } = renderHook(({ ok }) => useDayPrep('u1', day, ok), { initialProps: { ok: false } })
  await later()
  expect(db.invoke).not.toHaveBeenCalled()
  rerender({ ok: true })
  await waitFor(() => expect(result.current.prep?.day).toBe('Keep tonight light.'))
  expect(result.current.prep?.by).toBe('Symphony')
  rerender({ ok: false }); rerender({ ok: true }); await later()
  expect(db.invoke).toHaveBeenCalledTimes(1)
})
it('makes nothing for a person who did not ask, or for another day', async () => {
  renderHook(() => useDayPrep('u1', new Date()))
  await later()
  db.rows.personal_setup = { prep_on: true }
  const other = new Date(Date.now() + 3 * 86_400_000)
  renderHook(() => useDayPrep('u2', other))
  await later()
  expect(db.invoke).not.toHaveBeenCalled()
})
it('a prep from the vault wins', async () => {
  db.rows.personal_setup = { prep_on: true }
  db.rows.notes = [{ content: '## The day\nFrom Hermes.', vault_frontmatter: {} }]
  const day = new Date()
  const { result } = renderHook(() => useDayPrep('u1', day))
  await waitFor(() => expect(result.current.prep?.day).toBe('From Hermes.'))
  expect(result.current.again).toBeUndefined()
  expect(db.invoke).not.toHaveBeenCalled()
})
