// A paired wall has no calendar account of its own; the server answers for it.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchDisplayEvents } from './useWallData'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke } } }))
const from = new Date(2026, 11, 30), to = new Date(2027, 0, 6)

describe('fetchDisplayEvents', () => {
  beforeEach(() => { invoke.mockReset() })
  it('asks for the family calendars', async () => {
    invoke.mockResolvedValue({ data: { events: [{ title: 'Haircut' }], incomplete: false }, error: null })
    expect((await fetchDisplayEvents(from, to)).events).toHaveLength(1)
    expect(invoke.mock.calls[0][1].body.domain).toBe('family')
  })
  it('passes on that a calendar was missed', async () => {
    invoke.mockResolvedValue({ data: { events: [], incomplete: true }, error: null })
    expect((await fetchDisplayEvents(from, to)).incomplete).toBe(true)
  })
  it('throws on any failure, so it is never an empty day', async () => {
    invoke.mockResolvedValue({ data: null, error: { message: '404' } })
    await expect(fetchDisplayEvents(from, to)).rejects.toThrow()
    invoke.mockResolvedValue({ data: { error: 'x' }, error: null })
    await expect(fetchDisplayEvents(from, to)).rejects.toThrow()
  })
})
