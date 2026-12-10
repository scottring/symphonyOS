import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { makeHandler } from './handler.ts'

const URL_ = 'https://ref.supabase.co'
const META = `${URL_}/functions/v1/symphony-mcp/.well-known/oauth-protected-resource`
const post = (token: string) => new Request(`${URL_}/symphony-mcp`, {
  method: 'POST',
  headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
})
const withClaims = (getClaims: () => Promise<unknown>) =>
  makeHandler({ supabaseUrl: URL_, clientFor: () => ({ auth: { getClaims } }) as unknown as SupabaseClient })

describe('makeHandler', () => {
  // auth-js throws (not returns) for an expired or malformed token; access
  // tokens expire hourly, and only a 401 with the header makes Claude refresh.
  it('answers an expired token with 401 and the discovery header (review #1)', async () => {
    const res = await withClaims(async () => { throw new Error('JWT has expired') })(post('expired'))
    expect(res.status).toBe(401)
    expect(res.headers.get('WWW-Authenticate')).toBe(`Bearer resource_metadata="${META}"`)
  })

  it('answers a token Auth rejects with 401', async () => {
    const res = await withClaims(async () => ({ data: null, error: { message: 'bad' } }))(post('bad'))
    expect(res.status).toBe(401)
  })

  it('lists the tools for a valid token', async () => {
    const res = await withClaims(async () => ({ data: { claims: { sub: 'u-1' } }, error: null }))(post('good'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.result.tools).toHaveLength(35)
  })
})
