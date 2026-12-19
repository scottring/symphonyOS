import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AiUsageError } from '../_shared/aiUsage.ts'
import { handle, type Deps } from './handler.ts'
import { fakeDb, fakeModel, text, toolUse, type Prepare, type Tables } from './testkit.ts'
import { shareKey } from './suggestions.ts'

const ME = 'user-me'
const NOW = new Date('2026-12-19T10:00:00Z')
// What the database fills: user_id defaults to the caller, share_key is generated.
const asDb = (uid: string): Prepare => (table, row) => {
  const r = { ...row, user_id: row.user_id ?? uid }
  return table === 'plan_suggestions' ? { ...r, share_key: shareKey(String(r.scope), String(r.user_id)) } : r
}

const TRY_AGAIN = "Couldn't do that just now. Try again."
const TOO_LONG = 'That took too long. Try again.'

// The fixture household uses the app's default zone (UTC-5 in February); the trip is all-day, stored at local midnight.
const tables = (): Tables => ({
  households: [{ timezone: 'America/New_York' }],
  tasks: [
    { id: 'trip', user_id: ME, title: 'Family trip', scheduled_for: '2027-02-11T05:00:00Z', is_all_day: true, ends_on: '2027-02-14', location: 'The city', scope: 'compound', completed: false },
    { id: 'leg1', user_id: ME, title: 'Train out', scheduled_for: '2027-02-11T14:00:00Z', parent_task_id: 'trip', scope: 'compound', completed: false },
    { id: 'priv', user_id: ME, title: 'Appointment', scheduled_for: '2027-02-12T20:00:00Z', scope: 'individual', completed: false },
    { id: 'shared', user_id: ME, title: 'Bins out', scheduled_for: '2027-02-12T23:00:00Z', scope: 'compound', completed: false },
    { id: 'undated', user_id: ME, title: 'Some day trip', scheduled_for: null, scope: 'compound', completed: false },
  ],
  plan_runs: [],
  plan_suggestions: [],
})

const idea = (key: string, part = 'eat', sources: unknown[] = [{ id: 'leg1', table: 'tasks', label: 'Train out', scope: 'compound' }]) =>
  ({ key, part, kind: 'idea', title: `Idea ${key}`, why: 'They liked it last time', sources })

const saved = (items: unknown[]) => ({ content: [text('Here you go.'), toolUse('save_suggestions', { items })], stop_reason: 'tool_use' })

function setup(replies: (Record<string, unknown> | Error)[], t: Tables = tables(), env: Deps['env'] = { apiKey: 'k' }, uid = ME) {
  for (const r of t.plan_suggestions ?? []) Object.assign(r, asDb(uid)('plan_suggestions', r))
  const store = fakeDb(t, undefined, asDb(uid))
  const model = fakeModel(replies)
  const deps: Deps = { db: store.db, userId: uid, fetch: model.fetch, env, now: () => NOW }
  return { ...store, ...model, deps }
}

const look = (taskId = 'trip') => ({ action: 'look', taskId, today: '2026-12-19' })

let logged: ReturnType<typeof vi.spyOn>
beforeEach(() => { logged = vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { logged.mockRestore() })

describe('plan-helper look', () => {
  it('tells the model the household time zone and gives leg times in it', async () => {
    const s = setup([saved([])])
    await handle(look(), s.deps)
    const facts = JSON.stringify(s.bodies[0].messages)
    expect(facts).toContain('Times are in America/New_York')
    expect(facts).toContain('[date 2027-02-11T09:00-05:00] Train out')
  })

  it('drops a move whose task is not on the trip, keeps one that is', async () => {
    const needs = (key: string, taskId: string) => ({
      key, part: 'before', kind: 'needs_you', title: `Clash ${key}`, sources: [{ id: 'leg1', table: 'tasks', label: 'Train out' }],
      actions: [{ kind: 'move_task', taskId, to: '2027-02-10', label: 'Move it' }, { kind: 'ack', label: 'Fine' }],
    })
    const s = setup([saved([needs('before:known', 'shared'), needs('before:unknown', 'not-a-task')])])
    await handle(look(), s.deps)
    const byKey = Object.fromEntries(s.tables.plan_suggestions.map((r) => [r.key, r]))
    expect((byKey['before:known'].payload as { actions: { kind: string }[] }).actions.map((a) => a.kind)).toEqual(['move_task', 'ack'])
    expect((byKey['before:unknown'].payload as { actions: { kind: string }[] }).actions.map((a) => a.kind)).toEqual(['ack'])
    expect(String(s.tables.plan_runs[0].error)).toContain('before:unknown')
  })

  it('counts a move\'s target toward privacy: a private or unknown target makes the suggestion private', async () => {
    const needs = (key: string, taskId: string) => ({
      key, part: 'before', kind: 'needs_you', title: `Clash ${key}`, sources: [{ id: 'leg1', table: 'tasks', label: 'Train out', scope: 'compound' }],
      actions: [{ kind: 'move_task', taskId, to: '2027-02-10', label: 'Move it' }],
    })
    const s = setup([saved([needs('before:shared', 'shared'), needs('before:mine', 'priv'), needs('before:unknown', 'not-a-task')])])
    await handle(look(), s.deps)
    const byKey = Object.fromEntries(s.tables.plan_suggestions.map((r) => [r.key, r]))
    expect(byKey['before:shared'].scope).toBe('compound')
    expect(byKey['before:mine'].scope).toBe('individual')
    expect(byKey['before:unknown'].scope).toBe('individual')
  })

  it('shows the model what it suggested before, and does not bring back a dropped idea under a new key', async () => {
    const t = tables()
    t.plan_suggestions = [
      { id: 'd1', user_id: ME, task_id: 'trip', scope: 'compound', key: 'eat:pizza', part: 'eat', kind: 'idea', status: 'dropped', reason: 'Closed that week', payload: { title: 'Pizza by the river' }, run_id: 'r0' },
      { id: 'p1', user_id: ME, task_id: 'trip', scope: 'individual', key: 'todo:quiet', part: 'todo', kind: 'idea', status: 'open', payload: { title: 'A quiet hour' }, run_id: 'r0' },
    ]
    const s = setup([saved([
      { ...idea('eat:pizza-river'), title: 'Pizza by the River' },
      idea('todo:quiet', 'todo'),
      idea('eat:new'),
    ])], t)
    const res = await handle(look(), s.deps)
    const facts = JSON.stringify(s.bodies[0].messages)
    expect(facts).toContain('[key eat:pizza] [scope compound] [status dropped] Pizza by the river (reason: Closed that week)')
    expect(res.body).toMatchObject({ ok: true, count: 2 })
    const keys = s.tables.plan_suggestions.map((r) => r.key)
    expect(keys).not.toContain('eat:pizza-river')
    expect(keys).toContain('eat:new')
    // The model reused a private row's key: what it writes there stays private.
    expect(s.tables.plan_suggestions.filter((r) => r.key === 'todo:quiet').map((r) => r.scope)).toEqual(['individual'])
  })

  it('writes at most 3 ideas per part and ends the run ok', async () => {
    const s = setup([saved([idea('eat:a'), idea('eat:b'), idea('eat:c'), idea('eat:d')])])
    const res = await handle(look(), s.deps)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ ok: true, count: 3 })
    expect(s.tables.plan_suggestions.map((r) => r.key)).toEqual(['eat:a', 'eat:b', 'eat:c'])
    expect(s.tables.plan_suggestions.every((r) => r.run_id === res.body.runId && r.task_id === 'trip')).toBe(true)
    expect(s.tables.plan_runs).toHaveLength(1)
    expect(s.tables.plan_runs[0]).toMatchObject({ id: res.body.runId, status: 'ok', task_id: 'trip', user_id: ME, scope: 'compound' })
    expect(s.tables.plan_runs[0].finished_at).toBe(NOW.toISOString())
  })

  it('asks the model with web search (5 uses) and the save tool, on the default model', async () => {
    const s = setup([saved([])])
    await handle(look(), s.deps)
    const body = s.bodies[0] as { model: string; tools: { name: string; type?: string; max_uses?: number }[]; system: unknown; messages: { content: string }[] }
    expect(body.model).toBe('claude-sonnet-5-5')
    const search = body.tools.find((t) => t.name === 'web_search')
    expect(search).toMatchObject({ type: 'web_search_20260209', max_uses: 5 })
    expect(body.tools.some((t) => t.name === 'save_suggestions')).toBe(true)
    expect(JSON.stringify(body.messages)).toContain('[id trip]')
  })

  it('uses claude-sonnet-4-6 only when the env names it, and the default for anything else', async () => {
    const a = setup([saved([])], tables(), { apiKey: 'k', model: 'claude-sonnet-4-6' })
    await handle(look(), a.deps)
    expect(a.bodies[0].model).toBe('claude-sonnet-4-6')
    const b = setup([saved([])], tables(), { apiKey: 'k', model: 'claude-opus-9' })
    await handle(look(), b.deps)
    expect(b.bodies[0].model).toBe('claude-sonnet-5-5')
  })

  it('ends the run limited on an allowance refusal and returns its code', async () => {
    const s = setup([new AiUsageError('daily_limit', '2026-12-20T00:00:00Z')])
    const res = await handle(look(), s.deps)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ ok: false, code: 'ai_daily_limit', retry_at: '2026-12-20T00:00:00Z' })
    expect(String(res.body.error)).toMatch(/allowance/)
    expect(s.tables.plan_runs[0]).toMatchObject({ status: 'limited', error: 'ai_daily_limit' })
    expect(s.tables.plan_suggestions).toHaveLength(0)
  })

  it('ends the run failed on any other error, in plain words, keeping the detail on the run', async () => {
    const s = setup([new Error('network down')])
    const res = await handle(look(), s.deps)
    expect(res.body).toMatchObject({ ok: false, code: 'failed', error: TRY_AGAIN })
    expect(JSON.stringify(res.body)).not.toContain('network down')
    expect(s.tables.plan_runs[0]).toMatchObject({ status: 'failed', error: 'network down' })
    expect(logged).toHaveBeenCalled()
  })

  it('finishes ok with count 0 on an undated task and never calls the model', async () => {
    const s = setup([])
    const res = await handle(look('undated'), s.deps)
    expect(res.body).toMatchObject({ ok: true, count: 0 })
    expect(s.bodies).toHaveLength(0)
    expect(s.tables.plan_runs[0]).toMatchObject({ status: 'ok' })
  })

  it('answers not_found and writes nothing for a task the person cannot read', async () => {
    const s = setup([])
    const res = await handle(look('someone-elses'), s.deps)
    expect(res.body).toMatchObject({ ok: false, code: 'not_found' })
    expect(s.writes).toHaveLength(0)
    expect(s.bodies).toHaveLength(0)
  })

  it('stores a suggestion citing a private task as individual, whatever scope the model claims', async () => {
    const s = setup([saved([
      idea('todo:near-appointment', 'todo', [{ id: 'priv', table: 'tasks', label: 'Appointment', scope: 'compound' }]),
      idea('todo:unknown', 'todo', [{ id: 'not-in-context', table: 'notes', label: 'A note', scope: 'compound' }]),
      idea('todo:market', 'todo', [{ id: 'https://example.com/market', table: 'web', label: 'Winter market', scope: 'individual' }]),
    ])])
    await handle(look(), s.deps)
    const byKey = Object.fromEntries(s.tables.plan_suggestions.map((r) => [r.key, r]))
    expect(byKey['todo:near-appointment'].scope).toBe('individual')
    expect(byKey['todo:unknown'].scope).toBe('individual')
    expect(byKey['todo:market'].scope).toBe('compound')
    const web = (byKey['todo:market'].payload as { sources: { scope?: string }[] }).sources[0]
    expect(web.scope).toBeUndefined()
    const priv = (byKey['todo:near-appointment'].payload as { sources: { scope?: string }[] }).sources[0]
    expect(priv.scope).toBe('individual')
  })

  it('never sends user_id for suggestions, keeps kept rows and removes open ones no longer suggested', async () => {
    const t = tables()
    t.plan_suggestions = [
      { id: 'old-open', user_id: ME, task_id: 'trip', scope: 'compound', key: 'eat:gone', part: 'eat', kind: 'idea', status: 'open', payload: {}, run_id: 'r0' },
      { id: 'kept', user_id: 'user-other', task_id: 'trip', scope: 'compound', key: 'eat:a', part: 'eat', kind: 'idea', status: 'kept', payload: { title: 'Mine now' }, run_id: 'r0' },
      { id: 'shared-open', user_id: 'user-other', task_id: 'trip', scope: 'compound', key: 'eat:b', part: 'eat', kind: 'idea', status: 'open', payload: {}, run_id: 'r0' },
    ]
    const s = setup([saved([idea('eat:a'), idea('eat:b')])], t)
    const res = await handle(look(), s.deps)
    expect(res.body).toMatchObject({ ok: true, count: 1 })
    const upserts = s.writes.filter((w) => w.table === 'plan_suggestions' && w.op === 'upsert')
    expect(upserts.length).toBeGreaterThan(0)
    for (const w of upserts) for (const v of [w.values].flat() as Record<string, unknown>[]) expect(v).not.toHaveProperty('user_id')
    const rows = Object.fromEntries(s.tables.plan_suggestions.map((r) => [r.id, r]))
    expect(rows.kept.payload).toEqual({ title: 'Mine now' })
    expect(rows['shared-open']).toMatchObject({ user_id: 'user-other', run_id: res.body.runId })
    expect(rows['old-open']).toBeUndefined()
  })

  it('writes a second member\'s private row beside the first one\'s, same key', async () => {
    const t = tables()
    const health = { key: 'pack', part: 'packing', kind: 'checklist', title: 'Pack', sources: [], groups: [{ name: 'Clothes', items: [{ text: 'Coats' }] }, { name: 'Medicine', private: true, items: [{ text: 'Inhaler' }] }] }
    const a = setup([saved([health])], t, { apiKey: 'k' }, 'user-a')
    await handle(look(), a.deps)
    t.plan_runs = []
    // The second member, under RLS: another member's private rows are invisible.
    const store = fakeDb(t, undefined, asDb('user-b'), (table, r) => table !== 'plan_suggestions' || r.scope !== 'individual' || r.user_id === 'user-b')
    const model = fakeModel([saved([health])])
    const res = await handle(look(), { db: store.db, userId: 'user-b', fetch: model.fetch, env: { apiKey: 'k' }, now: () => NOW })
    expect(res.body).toMatchObject({ ok: true, count: 2 })
    expect(t.plan_runs[0].error ?? null).toBeNull()
    const all = t.plan_suggestions
    const priv = all.filter((r) => r.key === 'pack:private')
    expect(priv.map((r) => r.user_id).sort()).toEqual(['user-a', 'user-b'])
    const shared = all.filter((r) => r.key === 'pack')
    expect(shared).toHaveLength(1)
    expect(shared[0].user_id).toBe('user-a')
  })

  it('keeps going when one row is refused, and says so on the run', async () => {
    const store = fakeDb(tables(), (table, op, row) => (table === 'plan_suggestions' && op === 'upsert' && row.key === 'eat:b' ? 'row-level security' : null), asDb(ME))
    const model = fakeModel([saved([idea('eat:a'), idea('eat:b')])])
    const res = await handle(look(), { db: store.db, userId: ME, fetch: model.fetch, env: { apiKey: 'k' }, now: () => NOW })
    expect(res.body).toMatchObject({ ok: true, count: 1 })
    expect(store.tables.plan_runs[0].status).toBe('ok')
    expect(String(store.tables.plan_runs[0].error)).toContain('eat:b')
  })

  it('returns the running run without calling the model when one started under 3 minutes ago', async () => {
    const t = tables()
    t.plan_runs = [{ id: 'run-busy', task_id: 'trip', user_id: 'user-other', scope: 'compound', status: 'running', started_at: '2026-12-19T09:58:30Z' }]
    const s = setup([], t)
    const res = await handle(look(), s.deps)
    expect(res.body).toEqual({ ok: true, runId: 'run-busy', count: 0, already: true })
    expect(s.bodies).toHaveLength(0)
    expect(s.writes).toHaveLength(0)
  })

  it('starts a new run when the running one is stale', async () => {
    const t = tables()
    t.plan_runs = [{ id: 'run-stale', task_id: 'trip', user_id: ME, scope: 'compound', status: 'running', started_at: '2026-12-19T09:50:00Z' }]
    const s = setup([saved([])], t)
    const res = await handle(look(), s.deps)
    expect(res.body.runId).not.toBe('run-stale')
    expect(s.bodies).toHaveLength(1)
  })

  it('closes every run left running by a cut-off look as failed, timed out', async () => {
    const t = tables()
    t.plan_runs = [
      { id: 'run-stale', task_id: 'trip', user_id: ME, scope: 'compound', status: 'running', started_at: '2026-12-19T09:50:00Z' },
      { id: 'run-older', task_id: 'trip', user_id: 'user-other', scope: 'compound', status: 'running', started_at: '2026-12-18T08:00:00Z' },
      { id: 'run-done', task_id: 'trip', user_id: ME, scope: 'compound', status: 'ok', started_at: '2026-12-18T07:00:00Z', error: null },
      { id: 'run-elsewhere', task_id: 'other-trip', user_id: ME, scope: 'compound', status: 'running', started_at: '2026-12-18T07:00:00Z' },
    ]
    const s = setup([saved([])], t)
    const res = await handle(look(), s.deps)
    const byId = Object.fromEntries(s.tables.plan_runs.map((r) => [r.id, r]))
    for (const id of ['run-stale', 'run-older']) {
      expect(byId[id]).toMatchObject({ status: 'failed', error: 'timed out', finished_at: NOW.toISOString() })
      expect(byId[id].user_id).not.toBeUndefined()
    }
    expect(byId['run-done']).toMatchObject({ status: 'ok', error: null })
    expect(byId['run-elsewhere'].status).toBe('running')
    expect(byId[res.body.runId as string].status).toBe('ok')
    // The close never rewrites an owner.
    for (const w of s.writes.filter((x) => x.table === 'plan_runs' && x.op === 'update')) expect(w.values).not.toHaveProperty('user_id')
  })

  it('finishes the run failed, timed out, when the clock passes the deadline between model calls', async () => {
    const paused = { content: [{ type: 'server_tool_use', id: 'st1', name: 'web_search', input: { query: 'markets' } }], stop_reason: 'pause_turn' }
    const s = setup([paused, paused, saved([idea('eat:a')])])
    let t = NOW.getTime()
    const fetch = s.deps.fetch
    s.deps.fetch = ((u: unknown, i?: RequestInit) => { t += 70_000; return fetch(u as string, i) }) as typeof globalThis.fetch
    s.deps.now = () => new Date(t)
    const res = await handle(look(), s.deps)
    expect(s.bodies).toHaveLength(2)
    expect(res.body).toMatchObject({ ok: false, code: 'failed', error: TOO_LONG })
    expect(s.tables.plan_runs[0]).toMatchObject({ status: 'failed', error: 'timed out' })
    expect(s.tables.plan_suggestions).toHaveLength(0)
  })

  it('aborts a model call still running at the deadline and finishes the run failed, timed out', async () => {
    const s = setup([])
    let signal: AbortSignal | null | undefined
    s.deps.fetch = ((_u: unknown, init?: RequestInit) => new Promise((_resolve, reject) => {
      signal = init?.signal
      init?.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')))
    })) as typeof globalThis.fetch
    s.deps.deadlineMs = 20
    const res = await handle(look(), s.deps)
    expect(signal?.aborted).toBe(true)
    expect(res.body).toMatchObject({ ok: false, code: 'failed', error: TOO_LONG })
    expect(s.tables.plan_runs[0]).toMatchObject({ status: 'failed', error: 'timed out' })
  })

  it('continues a paused turn, passing the content and container back', async () => {
    const paused = { content: [{ type: 'server_tool_use', id: 'st1', name: 'web_search', input: { query: 'markets' } }], stop_reason: 'pause_turn', container: { id: 'c-1' } }
    const s = setup([paused, saved([idea('eat:a')])])
    const res = await handle(look(), s.deps)
    expect(res.body).toMatchObject({ ok: true, count: 1 })
    const second = s.bodies[1] as { messages: { role: string; content: unknown }[]; container?: string }
    expect(second.container).toBe('c-1')
    expect(second.messages[1]).toEqual({ role: 'assistant', content: paused.content })
  })

  it('nudges once, then fails the run when the model never saves', async () => {
    const s = setup([{ content: [text('Done looking.')], stop_reason: 'end_turn' }, { content: [text('Still nothing.')], stop_reason: 'end_turn' }])
    const res = await handle(look(), s.deps)
    expect(s.bodies).toHaveLength(2)
    expect(JSON.stringify(s.bodies[1].messages)).toContain('save_suggestions')
    expect(res.body).toMatchObject({ ok: false, code: 'failed', error: TRY_AGAIN })
    expect(s.tables.plan_runs[0]).toMatchObject({ status: 'failed', error: 'no suggestions saved (stop: end_turn)' })
  })

  it('rejects a malformed request', async () => {
    const s = setup([])
    expect((await handle({ action: 'look', taskId: 'trip', today: 'tomorrow' }, s.deps)).status).toBe(400)
    expect((await handle({ action: 'nap', taskId: 'trip', today: '2026-12-19' }, s.deps)).status).toBe(400)
    expect((await handle(null, s.deps)).status).toBe(400)
    expect(s.writes).toHaveLength(0)
  })
})

describe('plan-helper talk', () => {
  const talk = (messages: unknown) => ({ action: 'talk', taskId: 'trip', today: '2026-12-19', messages })

  it('runs a tool, then replies, and reports that data changed', async () => {
    const t = tables()
    t.plan_suggestions = [{ id: 's1', user_id: ME, task_id: 'trip', scope: 'compound', key: 'eat:a', part: 'eat', kind: 'idea', status: 'open', payload: { title: 'Pizza', why: 'x', sources: [] }, run_id: 'r0' }]
    const s = setup([
      { content: [toolUse('drop_suggestion', { key: 'eat:a', reason: 'Closed that week' })], stop_reason: 'tool_use' },
      { content: [text('Dropped the pizza place.')], stop_reason: 'end_turn' },
    ], t)
    const res = await handle(talk([{ role: 'user', content: 'The pizza place is closed that week' }]), s.deps)
    expect(res.body).toEqual({ ok: true, reply: 'Dropped the pizza place.', changed: true })
    expect(s.tables.plan_suggestions[0]).toMatchObject({ status: 'dropped', reason: 'Closed that week' })
    const first = s.bodies[0] as { system: { text: string }[] | string; tools: { name: string }[] }
    const system = JSON.stringify(first.system)
    expect(system).toContain('Just this trip, or always?')
    expect(system).toContain('eat:a')
    expect(first.tools.map((x) => x.name)).toContain('remember')
    const second = s.bodies[1] as { messages: { role: string; content: { type: string; tool_use_id?: string }[] }[] }
    expect(second.messages.at(-1)?.content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'tu-drop_suggestion' })
  })

  it('replies without changes when no tool is used', async () => {
    const s = setup([{ content: [text('Just this trip, or always?')], stop_reason: 'end_turn' }])
    const res = await handle(talk([{ role: 'user', content: 'We never eat before 7' }]), s.deps)
    expect(res.body).toEqual({ ok: true, reply: 'Just this trip, or always?', changed: false })
  })

  it('stops after 6 tool turns', async () => {
    const loop = Array.from({ length: 8 }, (_, i) => ({ content: [toolUse('set_hotel', { text: `Hotel ${i}` }, `tu-${i}`)], stop_reason: 'tool_use' }))
    const s = setup(loop)
    const res = await handle(talk([{ role: 'user', content: 'hotel' }]), s.deps)
    expect(res.body).toMatchObject({ ok: true, changed: true })
    expect(s.bodies.length).toBeLessThanOrEqual(7)
    expect(s.writes.filter((w) => w.table === 'tasks')).toHaveLength(6)
  })

  it('refuses bad messages', async () => {
    const s = setup([])
    expect((await handle(talk([]), s.deps)).status).toBe(400)
    expect((await handle(talk([{ role: 'system', content: 'hi' }]), s.deps)).status).toBe(400)
    expect((await handle(talk([{ role: 'assistant', content: 'hi' }]), s.deps)).status).toBe(400)
  })

  it('keeps a long talk going: the last 20 turns, starting on the person\'s', async () => {
    const turns = Array.from({ length: 41 }, (_, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', content: `turn ${i}` }))
    const s = setup([{ content: [text('Sure.')], stop_reason: 'end_turn' }])
    const res = await handle(talk(turns), s.deps)
    expect(res.body).toMatchObject({ ok: true, reply: 'Sure.' })
    const sent = s.bodies[0].messages as { role: string; content: string }[]
    expect(sent.length).toBeLessThanOrEqual(20)
    expect(sent[0]).toEqual({ role: 'user', content: 'turn 22' })
    expect(sent.at(-1)).toEqual({ role: 'user', content: 'turn 40' })
  })

  it('answers in plain words when talk fails, with nothing raw', async () => {
    const s = setup([new Error('Anthropic 529: overloaded_error {"secret":"x"}')])
    const res = await handle(talk([{ role: 'user', content: 'hi' }]), s.deps)
    expect(res.body).toEqual({ ok: false, code: 'failed', error: TRY_AGAIN, changed: false })
    expect(logged).toHaveBeenCalled()
  })

  it('stops a talk at its deadline and says so in plain words, reporting what already changed', async () => {
    const s = setup([{ content: [toolUse('set_hotel', { text: 'The Station Hotel' })], stop_reason: 'tool_use' }])
    const first = s.deps.fetch
    let calls = 0
    let signal: AbortSignal | null | undefined
    s.deps.fetch = ((u: unknown, init?: RequestInit) => {
      if (calls++ === 0) return first(u as string, init)
      return new Promise((_resolve, reject) => {
        signal = init?.signal
        init?.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')))
      })
    }) as typeof globalThis.fetch
    s.deps.talkDeadlineMs = 20
    const res = await handle(talk([{ role: 'user', content: 'We are at the Station Hotel' }]), s.deps)
    expect(signal?.aborted).toBe(true)
    expect(res.body).toEqual({ ok: false, code: 'failed', error: TOO_LONG, changed: true })
  })

  it('returns the allowance code when talk is refused', async () => {
    const s = setup([new AiUsageError('monthly_limit')])
    const res = await handle(talk([{ role: 'user', content: 'hi' }]), s.deps)
    expect(res.body).toMatchObject({ ok: false, code: 'ai_monthly_limit' })
  })
})
