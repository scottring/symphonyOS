import { describe, expect, it } from 'vitest'
import { bearerToken, protectedResourceMetadata, unauthorized } from './auth.ts'

const req = (authorization?: string) =>
  new Request('https://x/functions/v1/symphony-mcp', { headers: authorization ? { authorization } : {} })

describe('bearerToken', () => {
  it('reads a bearer token, any case', () => {
    expect(bearerToken(req('Bearer abc'))).toBe('abc')
    expect(bearerToken(req('bearer abc'))).toBe('abc')
  })
  it('refuses other schemes, a missing header and an empty token', () => {
    expect(bearerToken(req('Basic abc'))).toBeNull()
    expect(bearerToken(req())).toBeNull()
    expect(bearerToken(req('Bearer '))).toBeNull()
  })
})

describe('unauthorized', () => {
  it('points Claude at the resource metadata so it can sign in', () => {
    const res = unauthorized('https://x/.well-known/oauth-protected-resource')
    expect(res.status).toBe(401)
    expect(res.headers.get('WWW-Authenticate')).toBe('Bearer resource_metadata="https://x/.well-known/oauth-protected-resource"')
    expect(res.headers.get('Access-Control-Expose-Headers')).toContain('WWW-Authenticate')
  })
})

describe('protectedResourceMetadata', () => {
  it('names Supabase Auth as the authorization server', () => {
    expect(protectedResourceMetadata('https://r', 'https://i/auth/v1')).toEqual({
      resource: 'https://r',
      authorization_servers: ['https://i/auth/v1'],
      bearer_methods_supported: ['header'],
      resource_name: 'Symphony',
    })
  })
})
