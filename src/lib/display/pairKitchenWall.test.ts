import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pairKitchenWall } from './pairKitchenWall'

const f = vi.hoisted(() => ({
  getSession: vi.fn(), setSession: vi.fn(), home: vi.fn(), create: vi.fn(),
  signIn: vi.fn(), claim: vi.fn(), signOut: vi.fn(), adultSignOut: vi.fn(),
}))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: f.getSession, setSession: f.setSession, signOut: f.adultSignOut }, rpc: f.home },
}))
vi.mock('@supabase/supabase-js', () => ({ createClient: f.create }))

const display = { user: { id: 'wall', is_anonymous: true }, access_token: 'sample', refresh_token: 'sample' }
const wall = { household_id: 'home', family_member_id: null, layout: null }
const adult = { data: { session: { user: { id: 'parent', is_anonymous: false } } } }

beforeEach(() => {
  vi.resetAllMocks()
  f.getSession.mockResolvedValue(adult)
  f.home.mockResolvedValue({ data: 'home' })
  f.create.mockReturnValue({ auth: { signInAnonymously: f.signIn, signOut: f.signOut }, rpc: f.claim })
  f.signIn.mockResolvedValue({ data: { session: display } })
  f.claim.mockResolvedValue({ data: wall })
  f.signOut.mockResolvedValue({})
  f.setSession.mockResolvedValue({ data: { session: display } })
})

describe('switching this browser to kitchen display mode', () => {
  it('only installs a confirmed same-household wall session', async () => {
    expect(await pairKitchenWall('abc234', 'parent')).toEqual({ ok: true, familyMemberId: null })
    expect(f.create.mock.calls[0][2].auth).toMatchObject({ persistSession: false, detectSessionInUrl: false, autoRefreshToken: false })
    expect(f.claim).toHaveBeenCalledWith('claim_display_pairing', { p_code: 'ABC234' })
    expect(f.setSession).toHaveBeenCalledTimes(1)
    expect(f.adultSignOut).not.toHaveBeenCalled()
    expect(f.signOut).not.toHaveBeenCalled()
  })

  it('leaves the original session untouched for an expired code', async () => {
    f.claim.mockResolvedValue({ error: { message: 'That code is not valid or has expired' } })
    expect(await pairKitchenWall('abc234', 'parent')).toMatchObject({ ok: false, error: expect.stringMatching(/expired/) })
    expect(f.setSession).not.toHaveBeenCalled()
    expect(f.adultSignOut).not.toHaveBeenCalled()
    expect(f.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it.each([{ ...wall, household_id: 'elsewhere' }, { ...wall, family_member_id: 'kid' }, { ...wall, layout: 'list' }])(
    'cleans up a mismatch without switching accounts (%o)', async data => {
      f.claim.mockResolvedValueOnce({ data })
      expect((await pairKitchenWall('ABC234', 'parent')).ok).toBe(false)
      expect(f.claim).toHaveBeenLastCalledWith('display_leave')
      expect(f.adultSignOut).not.toHaveBeenCalled()
      expect(f.setSession).not.toHaveBeenCalled()
    })

  it('does not replace a different login after a concurrent sign-in', async () => {
    f.getSession.mockResolvedValueOnce(adult).mockResolvedValueOnce({ data: { session: null } })
    expect((await pairKitchenWall('ABC234', 'parent')).ok).toBe(false)
    expect(f.claim).toHaveBeenLastCalledWith('display_leave')
    expect(f.setSession).not.toHaveBeenCalled()
  })

  it('cannot pair over an existing restricted display', async () => {
    f.getSession.mockResolvedValue({ data: { session: display } })
    expect((await pairKitchenWall('ABC234', 'wall')).ok).toBe(false)
    expect(f.create).not.toHaveBeenCalled()
  })
})
