import { describe, expect, it } from 'vitest'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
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
    expect(SYMPHONY_TOOL_NAMES).toHaveLength(35)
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
})
