import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { weekPreview, type WeekPreviewOptions } from './weekPreview'

const origin = 'https://preview.example'
const owner = 'member-a'
const auth = 'Bearer test-only'
const question = {
  mode: 'week-draft', owner,
  week: {
    dates: ['2031-01-01'], now: '2030-12-30 15:00', zone: 'America/New_York',
    messages: [{ role: 'user', text: 'Find quiet time' }], visible: ['Busy at noon'], draft: [], useMemory: false,
  },
}
const draft = {
  reply: 'Is the morning quiet?',
  blocks: [{ date: '2031-01-01', start: '09:00', minutes: 90, title: 'Write', question: '', context: 'work' }],
}
const notes = vi.fn(() => { throw new Error('unexpected read') })
let surface = 'member'
let allowed = true
const client = vi.fn(() => ({
  auth: { getUser: async (token: string) => ({ data: { user: token === 'test-only' ? { id: owner } : null } }) },
  rpc: async (name: string) => ({ data: name === 'my_surface' ? surface : null }),
  from: notes,
}))
const ledger = vi.fn(async (url: string, init: RequestInit) => {
  const data = JSON.parse(String(init.body))
  expect(data.p_user).toBe(owner)
  expect(JSON.stringify(data)).not.toContain('Busy at noon')
  if (url.endsWith('/reserve_ai_budget'))
    return Response.json(allowed ? { allowed, reservation_id: 'id' } : { allowed, reason: 'daily_limit' })
  expect(url).toMatch(/settle_ai_budget$/)
  return Response.json({})
})
const transport = vi.fn(async (_url: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body))
  expect(body.tools.map((t: {name: string}) => t.name)).toEqual(['preview_week'])
  expect(body.messages[0].content).toContain('Busy at noon')
  return Response.json({ usage: { input_tokens: 5, output_tokens: 5 }, stop_reason: 'tool_use',
    content: [{ type: 'tool_use', name: 'preview_week', input: draft }] })
})
const opts = { origin, key: 'fixture', model: 'test', client, transport } as unknown as WeekPreviewOptions
function ask(body: object, source = origin, bearer = auth, config = opts) {
  const request = new Request('https://test.invalid', {
    method: 'POST', headers: { origin: source, authorization: bearer, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  // happy-dom filters the Origin header in browser-constructed requests.
  request.headers.set('origin', source)
  return weekPreview(request, config)
}
beforeEach(() => {
  vi.clearAllMocks()
  surface = 'member'
  allowed = true
  vi.stubGlobal('Deno', { env: { get: (name: string) => name === 'SUPABASE_URL' ? 'https://test.invalid' : 'test' } })
  vi.stubGlobal('fetch', ledger)
})
afterEach(() => vi.unstubAllGlobals())
describe('separate Week preview', () => {
  it('rejects other origins before creating clients and permits a matching preflight', async () => {
    expect((await ask(question, 'https://example.org')).status).toBe(403)
    const preflight = new Request('https://test.invalid', { method: 'OPTIONS' })
    preflight.headers.set('origin', origin)
    const res = await weekPreview(preflight, opts)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin)
    expect(client).not.toHaveBeenCalled()
  })
  it('checks identity, surface and configuration before advertising readiness', async () => {
    const probe = { mode: question.mode, owner, probe: true }
    expect((await ask(probe, origin, 'Bearer wrong')).status).toBe(401)
    expect((await ask({ ...probe, owner: 'other' })).status).toBe(403)
    for (surface of ['display', 'unknown']) expect((await ask(probe)).status).toBe(403)
    surface = 'member'
    expect((await ask(probe, origin, auth, { ...opts, key: '' })).status).toBe(503)
    expect(await (await ask(probe)).json()).toEqual({ planner: 'week-draft-v1' })
    expect(ledger).not.toHaveBeenCalled()
    expect(notes).not.toHaveBeenCalled()
    expect(transport).not.toHaveBeenCalled()
  })
  it('rejects agent messages, invalid dates and the wall', async () => {
    for (const body of [{ ...question, messages: [] }, { ...question, surface: 'wall' },
      { ...question, week: { ...question.week, dates: ['bad'] } }])
      expect((await ask(body)).status).toBe(400)
    expect(transport).not.toHaveBeenCalled()
  })
  it('stops at allowance refusal', async () => {
    allowed = false
    expect((await ask(question)).status).toBe(429)
    expect(transport).not.toHaveBeenCalled()
  })
  it('returns a private draft through the normal budget guard with no memory by default', async () => {
    expect(await (await ask(question)).json()).toEqual(draft)
    expect(notes).not.toHaveBeenCalled()
    expect(transport).toHaveBeenCalledOnce()
    expect(ledger).toHaveBeenCalledTimes(2)
  })
})
