import { describe, expect, it } from 'vitest'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { PAINTED, townMap } from '../../../../src/lib/town/places.ts'
import { TOWN_PLACES, mapLine, namedPlaces } from '../townPlaces.ts'
import { TASKS, searchDb } from '../searchTestDb.ts'
import { registerSymphonyTools, SYMPHONY_TOOL_NAMES, type ToolContext } from './register.ts'

// A recording stand-in for the supabase client: every query chain is kept as
// [table, [method, ...args][]] so a test can read what was asked for.
type Call = [string, ...unknown[]]
function recordingDb() {
  const chains: { table: string; calls: Call[] }[] = []
  const from = (table: string) => {
    const chain = { table, calls: [] as Call[] }
    chains.push(chain)
    let inserted: Record<string, unknown> | null = null
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'neq', 'gte', 'gt', 'lte', 'lt', 'in', 'is', 'or', 'not', 'ilike', 'order', 'limit', 'update', 'delete', 'upsert', 'maybeSingle']) {
      q[m] = (...args: unknown[]) => { chain.calls.push([m, ...args]); return q }
    }
    q.insert = (values: Record<string, unknown>) => { chain.calls.push(['insert', values]); inserted = values; return q }
    q.single = async () => ({ data: { id: 't-1', ...(inserted ?? {}) }, error: null })
    q.then = (resolve: (v: { data: unknown[]; error: null }) => void) => resolve({ data: [], error: null })
    return q
  }
  return { db: { from } as unknown as ToolContext['db'], chains }
}

async function connect(ctx: ToolContext) {
  const server = new McpServer({ name: 'symphony', version: '1.0.0' })
  registerSymphonyTools(server, ctx)
  const [a, b] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '1.0.0' })
  await Promise.all([server.connect(a), client.connect(b)])
  return client
}

describe('registerSymphonyTools', () => {
  it('lists every tool', async () => {
    const { db } = recordingDb()
    const client = await connect({ db, userId: 'u-1' })
    const { tools } = await client.listTools()
    expect(SYMPHONY_TOOL_NAMES).toHaveLength(38)
    expect(tools.map((t) => t.name)).toEqual([...SYMPHONY_TOOL_NAMES])
  })

  it('create_task stores a date-only day at Eastern midnight, as the signed-in person', async () => {
    const { db, chains } = recordingDb()
    const client = await connect({ db, userId: 'u-1' })
    await client.callTool({ name: 'symphony_create_task', arguments: { title: 'x', scheduled_for: '2026-12-10' } })
    const insert = chains.find((c) => c.table === 'tasks')!.calls.find((c) => c[0] === 'insert')![1] as Record<string, unknown>
    expect(insert).toMatchObject({ title: 'x', scheduled_for: '2026-12-10T05:00:00.000Z', bucket: 'timed', user_id: 'u-1' })
  })

  it("daily summary uses the household's today in the evening", async () => {
    const { db, chains } = recordingDb()
    const client = await connect({ db, userId: 'u-1', now: () => new Date('2026-12-03T02:30:00Z') })
    const res = await client.callTool({ name: 'symphony_daily_summary', arguments: {} })
    const body = JSON.parse((res.content as { text: string }[])[0].text)
    expect(body.date).toBe('2026-12-02')
    const today = chains.filter((c) => c.table === 'tasks')[0].calls
    expect(today).toContainEqual(['gte', 'scheduled_for', '2026-12-02T05:00:00.000Z'])
    expect(today).toContainEqual(['lt', 'scheduled_for', '2026-12-03T05:00:00.000Z'])
  })

  it("list_tasks for a day uses that day's Eastern bounds (review #2)", async () => {
    const { db, chains } = recordingDb()
    const client = await connect({ db, userId: 'u-1' })
    await client.callTool({ name: 'symphony_list_tasks', arguments: { scheduled_for: '2026-12-02' } })
    const calls = chains.find((c) => c.table === 'tasks')!.calls
    expect(calls).toContainEqual(['gte', 'scheduled_for', '2026-12-02T05:00:00.000Z'])
    expect(calls).toContainEqual(['lt', 'scheduled_for', '2026-12-03T05:00:00.000Z'])
  })
  const insertOf = (chains: ReturnType<typeof recordingDb>['chains'], table = 'tasks') =>
    chains.find((c) => c.table === table)!.calls.find((c) => c[0] === 'insert')![1] as Record<string, unknown>
  const updateOf = (chains: ReturnType<typeof recordingDb>['chains'], table = 'tasks') =>
    chains.filter((c) => c.table === table).flatMap((c) => c.calls).find((c) => c[0] === 'update')![1] as Record<string, unknown>

  it('create_task shares a Family task with the household and keeps Personal and Work private', async () => {
    for (const [context, scope] of [['family', 'compound'], ['personal', 'individual'], ['work', 'individual']]) {
      const { db, chains } = recordingDb()
      const client = await connect({ db, userId: 'u-1' })
      await client.callTool({ name: 'symphony_create_task', arguments: { title: 'x', context } })
      expect(insertOf(chains)).toMatchObject({ context, scope })
    }
  })

  it('create_task takes a deadline and the someday list', async () => {
    const { db, chains } = recordingDb()
    const client = await connect({ db, userId: 'u-1' })
    await client.callTool({ name: 'symphony_create_task', arguments: { title: 'x', bucket: 'someday', due_on: '2027-01-15' } })
    expect(insertOf(chains)).toMatchObject({ bucket: 'someday', due_on: '2027-01-15' })
  })

  it('update_task lets an item go and brings it back', async () => {
    const at = new Date('2026-12-13T15:00:00Z')
    const go = recordingDb()
    await (await connect({ db: go.db, userId: 'u-1', now: () => at })).callTool({ name: 'symphony_update_task', arguments: { id: 't-1', let_go: true } })
    expect(updateOf(go.chains)).toMatchObject({ dismissed_at: at.toISOString() })
    expect(updateOf(go.chains)).not.toHaveProperty('let_go')
    const back = recordingDb()
    await (await connect({ db: back.db, userId: 'u-1' })).callTool({ name: 'symphony_update_task', arguments: { id: 't-1', let_go: false } })
    expect(updateOf(back.chains)).toMatchObject({ dismissed_at: null })
  })

  it('update_task moving a task to Personal makes it private again', async () => {
    const { db, chains } = recordingDb()
    await (await connect({ db, userId: 'u-1' })).callTool({ name: 'symphony_update_task', arguments: { id: 't-1', context: 'personal' } })
    expect(updateOf(chains)).toMatchObject({ context: 'personal', scope: 'individual' })
  })

  it('list_tasks hides let-go items unless asked', async () => {
    const hidden = recordingDb()
    await (await connect({ db: hidden.db, userId: 'u-1' })).callTool({ name: 'symphony_list_tasks', arguments: {} })
    expect(hidden.chains[0].calls).toContainEqual(['is', 'dismissed_at', null])
    const shown = recordingDb()
    await (await connect({ db: shown.db, userId: 'u-1' })).callTool({ name: 'symphony_list_tasks', arguments: { include_let_go: true } })
    expect(shown.chains[0].calls).not.toContainEqual(['is', 'dismissed_at', null])
  })

  it('list_tasks finds a task by separate words, in its title or notes (2026-12-31)', async () => {
    const client = await connect({ db: searchDb({ tasks: TASKS }) as never, userId: 'u-1' })
    const res = await client.callTool({ name: 'symphony_list_tasks', arguments: { search: 'where are the Bo profile drafts?' } })
    const text = (res.content as { text: string }[])[0].text
    const found = JSON.parse(text.slice(text.indexOf('['))) as { id: string }[]
    expect(found[0]?.id).toBe('t-draft')
    expect(found.map((t) => t.id)).not.toContain('t-unrelated')
  })

  it('daily summary leaves let-go items out of today, inbox, waiting and overdue', async () => {
    const { db, chains } = recordingDb()
    await (await connect({ db, userId: 'u-1' })).callTool({ name: 'symphony_daily_summary', arguments: {} })
    const taskChains = chains.filter((c) => c.table === 'tasks')
    expect(taskChains).toHaveLength(4)
    for (const c of taskChains) expect(c.calls).toContainEqual(['is', 'dismissed_at', null])
  })

  it('has no goal tools and no month or season list', async () => {
    const { tools } = await (await connect({ db: recordingDb().db, userId: 'u-1' })).listTools()
    expect(tools.filter((t) => /goal/.test(t.name))).toEqual([])
    const create = tools.find((t) => t.name === 'symphony_create_task')!.inputSchema.properties as Record<string, { enum?: string[] }>
    expect(create.bucket.enum).toEqual(['inbox', 'timed', 'week', 'someday'])
  })

  it('the Later list finds rows still saved under month and season', async () => {
    const { db, chains } = recordingDb()
    await (await connect({ db, userId: 'u-1' })).callTool({ name: 'symphony_list_tasks', arguments: { bucket: 'someday' } })
    expect(chains[0].calls).toContainEqual(['in', 'bucket', ['someday', 'month', 'quarter']])
  })

  it('hangs a task in a room, moves it, takes it down and finds it there', async () => {
    const made = recordingDb()
    await (await connect({ db: made.db, userId: 'u-1' })).callTool({ name: 'symphony_create_task', arguments: { title: 'x', place: 'kitchen' } })
    expect(insertOf(made.chains)).toMatchObject({ place: 'kitchen' })
    const gone = recordingDb()
    await (await connect({ db: gone.db, userId: 'u-1' })).callTool({ name: 'symphony_update_task', arguments: { id: 't-1', place: null } })
    expect(updateOf(gone.chains)).toMatchObject({ place: null })
    const found = recordingDb()
    await (await connect({ db: found.db, userId: 'u-1' })).callTool({ name: 'symphony_list_tasks', arguments: { place: 'bills' } })
    expect(found.chains[0].calls).toContainEqual(['eq', 'place', 'bills'])
  })

  it('never writes a place nobody gave, so tasks without one save as before', async () => {
    const { db, chains } = recordingDb()
    await (await connect({ db, userId: 'u-1' })).callTool({ name: 'symphony_create_task', arguments: { title: 'x' } })
    expect(insertOf(chains)).not.toHaveProperty('place')
  })

  it('knows the same rooms as the apps', () => {
    expect(TOWN_PLACES).toEqual(Object.fromEntries(PAINTED.flatMap((b) => b.rooms.map((r) => [r.id, `${b.name}: ${r.name}`]))))
  })
  it('reads a person\'s own names the way the apps do, theirs over the family\'s', () => {
    const family = { buildings: { school: { name: 'Studio' }, shops: { off: true } }, rooms: { kroom: { name: 'Liam’s room' }, yard: { off: true } } }
    const own = { rooms: { kroom: { name: 'The boy’s room' }, yard: { off: false } } }
    const rows = [{ household_id: null, choices: own }, { household_id: 'h', choices: family }]
    const theirs = townMap(family, own).buildings.flatMap((b) => b.rooms.map((r) => [r.id, `${b.name}: ${r.name}`]))
    expect(namedPlaces(rows)).toEqual(Object.fromEntries(theirs))
    expect(mapLine(rows)).toContain('kroom = Home: The boy’s room')
    expect(mapLine(rows)).toContain('never use: food, wear')
    expect(mapLine([])).toBe('')
  })
})
