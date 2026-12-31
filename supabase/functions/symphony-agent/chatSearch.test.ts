// "Where are the guy profile drafts?" found nothing (2026-12-31): the words
// were all there, but in no title as one phrase, and with the embedding
// provider refusing calls the note search had only that phrase to go on.
// Through the real chat handler, with made-up names.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NOTES, TASKS, searchDb } from '../_shared/searchTestDb.ts'

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }))
vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({ createClient }))

let handler: (request: Request) => Promise<Response>
const env: Record<string, string> = {
  SUPABASE_URL: 'https://example.invalid', SUPABASE_ANON_KEY: 'k', ANTHROPIC_API_KEY: 'k', OPENAI_API_KEY: 'k', SUPABASE_SERVICE_ROLE_KEY: 'k',
}
beforeEach(() => {
  vi.resetModules()
  vi.stubGlobal('Deno', { env: { get: (n: string) => env[n] }, serve: (h: typeof handler) => { handler = h } })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

/** Ask, let the model call one tool, and return what that tool told it. */
async function toolResult(name: string, input: Record<string, unknown>, opts: { embeddings?: boolean; semantic?: unknown; surface?: string } = {}) {
  const db = searchDb({ tasks: TASKS, notes: NOTES }, (fn) =>
    fn === 'search_notes_semantic' ? (opts.semantic ?? { data: [], error: null })
      : fn === 'my_surface' ? { data: 'member', error: null }
        : { data: { allowed: true }, error: null })
  createClient.mockReturnValue({ ...db, auth: { getUser: async () => ({ data: { user: { id: 'u-1' } }, error: null }) } })
  const bodies: { messages: { content: unknown }[] }[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (url.includes('/rest/v1/rpc/')) return new Response(JSON.stringify({ allowed: true, reservation_id: 'r' }))
    if (url.includes('/embeddings')) {
      return opts.embeddings ? new Response(JSON.stringify({ data: [{ embedding: [0.1] }] })) : new Response('{"error":"refused"}', { status: 429 })
    }
    bodies.push(JSON.parse(init.body as string))
    return new Response(JSON.stringify(bodies.length === 1
      ? { content: [{ type: 'tool_use', id: 'x', name, input }], stop_reason: 'tool_use' }
      : { content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn' }))
  }))
  await import('./index.ts')
  const res = await handler(new Request('https://example.invalid/agent', {
    method: 'POST', headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'Where are the Bo profile drafts?' }], ...(opts.surface ? { surface: opts.surface } : {}) }),
  }))
  await res.text()
  const sent = JSON.stringify(bodies[1].messages.at(-1)!.content)
  return { sent, at: (id: string) => sent.indexOf(`\\"${id}\\"`), db }
}

describe('where are the Bo profile drafts?', () => {
  for (const words of ['Bo profile', 'Bo profile drafts', 'where are the Bo profile drafts?']) {
    it(`finds the task for "${words}", best match first`, async () => {
      const r = await toolResult('symphony_list_tasks', { search: words })
      expect(r.at('t-draft')).toBeGreaterThan(-1)
      expect(r.at('t-unrelated')).toBe(-1)
      if (r.at('t-old') > -1) expect(r.at('t-draft')).toBeLessThan(r.at('t-old'))
    })
    it(`finds the note for "${words}" while embeddings are refused`, async () => {
      const r = await toolResult('symphony_search_notes', { query: words })
      expect(r.at('n-profile')).toBeGreaterThan(-1)
      expect(r.at('n-unrelated')).toBe(-1)
      if (r.at('n-log') > -1) expect(r.at('n-profile')).toBeLessThan(r.at('n-log'))
    })
  }

  it('finds a note that has no embedding even when the meaning search finds others', async () => {
    const semantic = { data: [{ ...NOTES[2], similarity: 0.4 }], error: null }
    const r = await toolResult('symphony_search_notes', { query: 'Bo profile drafts' }, { embeddings: true, semantic })
    expect(r.at('n-profile')).toBeGreaterThan(-1)
    expect(r.at('n-unrelated')).toBeGreaterThan(-1)
  })

  it('still answers from the words when the meaning search fails', async () => {
    const r = await toolResult('symphony_search_notes', { query: 'Bo profile drafts' }, { embeddings: true, semantic: { data: null, error: { message: 'timeout' } } })
    expect(r.at('n-profile')).toBeGreaterThan(-1)
  })

  it('on the kitchen wall a search still sees family tasks only, and no notes', async () => {
    const tasks = await toolResult('symphony_list_tasks', { search: 'Bo profile drafts' }, { surface: 'wall' })
    expect(tasks.at('t-draft')).toBe(-1)
    expect(tasks.at('t-old')).toBeGreaterThan(-1)
    vi.resetModules()
    const notes = await toolResult('symphony_search_notes', { query: 'Bo profile drafts' }, { surface: 'wall' })
    expect(notes.sent).toContain('not available on the kitchen wall')
  })
})
