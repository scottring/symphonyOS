// A stateful stand-in for the supabase client, for the school tools' tests.
// Every query chain is recorded as [table, [method, ...args][]]. Reads return
// every row of the table (filters are recorded, not applied); inserts and
// upserts append, so a second call sees the first call's rows.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { registerSymphonyTools, type ToolContext } from './register.ts'

type Call = [string, ...unknown[]]
export function fakeDb(tables: Record<string, Record<string, unknown>[] | Record<string, unknown>>, opts: { failWrite?: string; rpcData?: unknown } = {}) {
  const chains: { table: string; calls: Call[] }[] = []
  const rpcs: [string, Record<string, unknown>][] = []
  const rowsOf = (t: string) => {
    const v = tables[t]
    return Array.isArray(v) ? v : v ? [v] : (tables[t] = [])
  }
  const from = (table: string) => {
    const chain = { table, calls: [] as Call[] }
    chains.push(chain)
    let written: Record<string, unknown>[] | null = null
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'neq', 'gte', 'gt', 'lte', 'lt', 'in', 'is', 'or', 'not', 'order', 'limit', 'update', 'delete']) {
      q[m] = (...args: unknown[]) => { chain.calls.push([m, ...args]); return q }
    }
    for (const m of ['insert', 'upsert']) {
      q[m] = (values: Record<string, unknown> | Record<string, unknown>[], opts?: unknown) => {
        chain.calls.push([m, values, opts])
        written = Array.isArray(values) ? values : [values]
        ;(rowsOf(table) as Record<string, unknown>[]).push(...written)
        return q
      }
    }
    const error = () => (written && opts.failWrite === table ? { message: 'write refused' } : null)
    const result = () => ({ data: written ?? rowsOf(table), error: error() })
    q.single = async () => ({ data: { id: 'row-1', ...((written ?? rowsOf(table))[0] ?? {}) }, error: null })
    q.maybeSingle = async () => ({ data: (written ?? rowsOf(table))[0] ?? null, error: null })
    q.then = (resolve: (v: unknown) => void) => resolve(result())
    return q
  }
  const rpc = async (name: string, args: Record<string, unknown>) => {
    rpcs.push([name, args])
    return { data: 'rpcData' in opts ? opts.rpcData : { digest_id: 'digest-1', marked: 3 }, error: null }
  }
  return { db: { from, rpc } as unknown as ToolContext['db'], chains, rpcs, tables }
}

export async function connect(ctx: ToolContext) {
  const server = new McpServer({ name: 'symphony', version: '1.0.0' })
  registerSymphonyTools(server, ctx)
  const [a, b] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '1.0.0' })
  await Promise.all([server.connect(a), client.connect(b)])
  return client
}

export async function call(client: Client, name: string, args: Record<string, unknown>) {
  const res = await client.callTool({ name, arguments: args })
  const text = (res.content as { text: string }[])[0].text
  return res.isError ? { error: text, isError: true } : JSON.parse(text)
}
