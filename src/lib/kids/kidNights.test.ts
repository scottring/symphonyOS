import { describe, expect, it, vi } from 'vitest'
import { localYmd, readKidNight, setKidNight } from './kidNights'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

function fakeRead(result: { data: unknown; error: { message: string } | null }) {
  const calls: unknown[][] = []
  const q = {
    select: (...a: unknown[]) => { calls.push(['select', ...a]); return q },
    eq: (...a: unknown[]) => { calls.push(['eq', ...a]); return q },
    maybeSingle: async () => result,
  }
  return { client: { from: (t: string) => { calls.push(['from', t]); return q } }, calls }
}

describe('kid nights', () => {
  it('reads one kid’s morning from kid_nights', async () => {
    const { client, calls } = fakeRead({ data: { mark: 'wet' }, error: null })
    expect(await readKidNight('kaleb', '2026-12-12', client as never)).toBe('wet')
    expect(calls).toEqual([['from', 'kid_nights'], ['select', 'mark'], ['eq', 'family_member_id', 'kaleb'], ['eq', 'woke_on', '2026-12-12']])
  })

  it('no row, an error or an unknown mark reads as not answered', async () => {
    expect(await readKidNight('k', 'd', fakeRead({ data: null, error: null }).client as never)).toBeNull()
    expect(await readKidNight('k', 'd', fakeRead({ data: null, error: { message: 'no' } }).client as never)).toBeNull()
    expect(await readKidNight('k', 'd', fakeRead({ data: { mark: 'damp' }, error: null }).client as never)).toBeNull()
  })

  it('writes through set_kid_night, null to take the answer back', async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null })
    expect(await setKidNight('kaleb', '2026-12-12', 'dry', { rpc } as never)).toBe(true)
    expect(rpc).toHaveBeenCalledWith('set_kid_night', { p_member_id: 'kaleb', p_woke_on: '2026-12-12', p_mark: 'dry' })
    await setKidNight('kaleb', '2026-12-12', null, { rpc } as never)
    expect(rpc).toHaveBeenLastCalledWith('set_kid_night', { p_member_id: 'kaleb', p_woke_on: '2026-12-12', p_mark: null })
  })

  it('a refused write says so', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const rpc = vi.fn().mockResolvedValue({ error: { message: 'This tablet can only mark its own kid' } })
    expect(await setKidNight('kaleb', '2026-12-12', 'dry', { rpc } as never)).toBe(false)
  })

  it('the day is the local day', () => {
    expect(localYmd(new Date(2026, 11, 12, 0, 5))).toBe('2026-12-12')
  })
})
