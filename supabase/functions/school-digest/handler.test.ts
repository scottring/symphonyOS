import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { textBudget } from '../_shared/aiBudget.ts'

const h = vi.hoisted(() => ({
  serve: vi.fn(),
  paidFetch: vi.fn(),
  profile: { emailAddress: 'parent@example.com' } as Record<string, unknown>,
}))
vi.mock('../_shared/calendar-providers/googleConnection.ts', () => ({
  loadGoogleConnection: async () => ({
    connection: { id: 'g', refresh_token: 'r', access_token: 'a', token_expires_at: new Date(Date.now() + 3_600_000).toISOString() },
    error: null,
  }),
}))
vi.mock(
  'https://esm.sh/@supabase/supabase-js@2',
  () => ({ createClient: () => ({}) }),
)
vi.mock('../_shared/aiUsage.ts', () => ({
  guardedAiFetchFor: () => h.paidFetch,
  AiUsageError: class extends Error {},
}))
let handler: (request: Request) => Promise<Response>
beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    if (String(url).includes('/gmail/v1/users/me/profile')) return new Response(JSON.stringify(h.profile))
    throw new Error(`unexpected fetch ${url}`)
  })
  vi.stubGlobal('Deno', {
    serve: h.serve,
    env: {
      get: (key: string) => ({
        CAPTURE_SHARED_SECRET: 'test-secret',
        SUPABASE_URL: 'https://example.invalid',
        SUPABASE_SERVICE_ROLE_KEY: 'test-only',
        ANTHROPIC_API_KEY: 'test-only',
      }[key]),
    },
  })
  await import('./index.ts')
  handler = h.serve.mock.calls[0][0]
})
afterAll(() => vi.unstubAllGlobals())

describe('school digest boundary', () => {
  // 2026-10-16 to 10-20: the digest asked for an unpriced model, the budget
  // reservation refused every call, and the 5pm email silently stopped.
  it('requests a bounded text model present in the deployed pricing configuration', async () => {
    h.paidFetch.mockRejectedValue(new Error('stop after the first provider call'))
    await handler(new Request('https://example.invalid', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-capture-secret': 'test-secret' },
      body: JSON.stringify({ user_id: 'parent', sources: [{ label: 'Class', text: 'Bring sneakers Tuesday.' }] }),
    }))
    const budget = textBudget(h.paidFetch.mock.calls[0][1])
    expect(budget).not.toBeNull()
    const prices = readFileSync('supabase/migrations/20261015150000_ai_spend_ledger.sql', 'utf8')
    const configuredModels = [...prices.matchAll(/\('([^']+)',\s*\d+,\s*\d+,\s*null,/g)].map((match) => match[1])
    expect(configuredModels).toContain(budget?.model)
  })

  // 2026-11-16 to 12-01: the Google link lost mail access, and every 5pm
  // retry wrote the digest with Claude BEFORE Gmail refused the send. The
  // retries ran through the AI allowance, so the digest was blocked even on
  // ticks where nothing else was wrong. Check the mailbox first.
  it('does not call Claude when Gmail would refuse the send', async () => {
    h.paidFetch.mockClear()
    h.profile = { error: { code: 403, message: 'Request had insufficient authentication scopes.' } }
    const res = await handler(new Request('https://example.invalid', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-capture-secret': 'test-secret' },
      body: JSON.stringify({ user_id: 'parent', sources: [{ label: 'Class', text: 'Bring sneakers Tuesday.' }] }),
    }))
    expect(res.status).toBe(500)
    expect(await res.text()).toContain('Gmail profile fetch failed')
    expect(h.paidFetch).not.toHaveBeenCalled()
    h.profile = { emailAddress: 'parent@example.com' }
  })
})
