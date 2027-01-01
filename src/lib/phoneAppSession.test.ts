import { createClient } from '@supabase/supabase-js'
import { expect, it, vi } from 'vitest'

// The iPhone app signs its Kids' day page in by writing this shape
// (KidsDayScripts.session). supabase-js must use it, and never try to renew it:
// the app alone renews, or the two would sign each other out.
it('uses the sign-in the iPhone app hands over, and never renews it', async () => {
  const end = Math.floor(Date.now() / 1000) + 31_536_000
  const session = { access_token: 'from-the-app', token_type: 'bearer', refresh_token: 'held-by-the-app', expires_in: 31_536_000, expires_at: end, user: { id: 'u1', email: '', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' } }
  const kept: Record<string, string> = { 'sb-abc-auth-token': JSON.stringify(session) }
  const storage = { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => { kept[k] = v }, removeItem: (k: string) => { delete kept[k] } }
  const fetch = vi.fn(async (..._args: unknown[]) => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }))
  const client = createClient('https://abc.supabase.co', 'anon', { auth: { storage, persistSession: true, autoRefreshToken: true }, global: { fetch: fetch as never } })
  expect((await client.auth.getSession()).data.session?.user.id).toBe('u1')
  kept['sb-abc-auth-token'] = JSON.stringify({ ...session, access_token: 'newer' })
  await client.from('kid_days').select()
  expect(fetch.mock.calls).toHaveLength(1)
  expect(new Headers((fetch.mock.calls[0][1] as RequestInit).headers).get('authorization')).toBe('Bearer newer')
  await client.auth.stopAutoRefresh()
})
