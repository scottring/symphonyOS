// Test doubles for plan-helper: an in-memory Db that records every write, and
// a scripted model endpoint. Used only by the *.test.ts files beside it.

type Row = Record<string, unknown>
export type Tables = Record<string, Row[]>
export type Write = { table: string; op: 'insert' | 'update' | 'upsert' | 'delete'; values: unknown; filters: [string, unknown][] }
/** Return an error message to make one written row fail, as RLS would. */
export type Reject = (table: string, op: Write['op'], row: Row) => string | null
/** Fill what the database would (column defaults, generated columns) before a row is matched or stored. */
export type Prepare = (table: string, row: Row) => Row

/** False for rows RLS hides: they are never read, and an upsert landing on one is refused. */
export type Visible = (table: string, row: Row) => boolean

export function fakeDb(tables: Tables, reject: Reject = () => null, prepare: Prepare = (_t, r) => r, visible: Visible = () => true) {
  const writes: Write[] = []
  let next = 0
  const db = {
    from: (table: string) => {
      const rows = () => (tables[table] ??= [])
      const filters: [string, (r: Row) => boolean, unknown][] = []
      let op: { kind: Write['op']; values: unknown; onConflict?: string } | null = null
      let ord: { col: string; asc: boolean } | null = null
      let lim: number | null = null
      const matches = (r: Row) => visible(table, r) && filters.every(([, f]) => f(r))
      const exec = (): { data: Row[]; error: { message: string } | null } => {
        if (!op) {
          let out = rows().filter(matches)
          if (ord) { const o = ord; out = [...out].sort((a, b) => (o.asc ? 1 : -1) * String(a[o.col]).localeCompare(String(b[o.col]))) }
          return { data: lim === null ? out : out.slice(0, lim), error: null }
        }
        const record = { table, op: op.kind, values: op.values, filters: filters.map(([k, , v]) => [k, v] as [string, unknown]) }
        writes.push(record)
        if (op.kind === 'delete') {
          const gone = rows().filter(matches)
          tables[table] = rows().filter((r) => !matches(r))
          return { data: gone, error: null }
        }
        if (op.kind === 'update') {
          const hit = rows().filter(matches)
          for (const r of hit) { const msg = reject(table, 'update', r); if (msg) return { data: [], error: { message: msg } } }
          for (const r of hit) Object.assign(r, op.values as Row)
          return { data: hit, error: null }
        }
        const list = (Array.isArray(op.values) ? op.values : [op.values]) as Row[]
        const out: Row[] = []
        for (const raw of list) {
          const v = prepare(table, raw)
          const msg = reject(table, op.kind, v)
          if (msg) return { data: [], error: { message: msg } }
          const cols = op.onConflict?.split(',').map((c) => c.trim())
          const existing = cols ? rows().find((r) => cols.every((c) => r[c] === v[c])) : undefined
          if (existing && !visible(table, existing)) return { data: [], error: { message: 'new row violates row-level security policy' } }
          // On conflict only the sent columns change (user_id stays); generated ones recompute.
          if (existing) { Object.assign(existing, raw); Object.assign(existing, prepare(table, existing)); out.push(existing) } else {
            const row = { id: `${table}-${++next}`, ...v }
            rows().push(row)
            out.push(row)
          }
        }
        return { data: out, error: null }
      }
      const filter = (k: string, f: (r: Row) => boolean, v: unknown) => { filters.push([k, f, v]); return q }
      // deno-lint-ignore no-explicit-any
      const q: any = {
        select: () => q,
        eq: (k: string, v: unknown) => filter(k, (r) => r[k] === v, v),
        in: (k: string, v: unknown[]) => filter(k, (r) => v.includes(r[k]), v),
        gte: (k: string, v: string) => filter(k, (r) => String(r[k]) >= v, v),
        lt: (k: string, v: string) => filter(k, (r) => String(r[k]) < v, v),
        // Only the "col.ilike.%text%,…" form the functions use.
        or: (expr: string) => {
          const parts = expr.split(',').map((p) => p.match(/^(\w+)\.ilike\.%(.*)%$/)).filter(Boolean) as RegExpMatchArray[]
          return filter('or', (r) => parts.some(([, col, needle]) => String(r[col] ?? '').toLowerCase().includes(needle.toLowerCase())), expr)
        },
        order: (col: string, o?: { ascending?: boolean }) => { ord = { col, asc: o?.ascending !== false }; return q },
        limit: (n: number) => { lim = n; return q },
        insert: (values: unknown) => { op = { kind: 'insert', values }; return q },
        update: (values: unknown) => { op = { kind: 'update', values }; return q },
        upsert: (values: unknown, o?: { onConflict?: string }) => { op = { kind: 'upsert', values, onConflict: o?.onConflict }; return q },
        delete: () => { op = { kind: 'delete', values: null }; return q },
        maybeSingle: () => Promise.resolve().then(() => { const r = exec(); return { data: r.data[0] ?? null, error: r.error } }),
        single: () => Promise.resolve().then(() => { const r = exec(); return { data: r.data[0] ?? null, error: r.error ?? (r.data[0] ? null : { message: 'no row' }) } }),
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve().then(exec).then(res, rej),
      }
      return q
    },
  }
  return { db, writes, tables }
}

/** A scripted Anthropic endpoint: each call takes the next reply (or throws it). */
export function fakeModel(replies: (Record<string, unknown> | Error)[]) {
  const bodies: Record<string, unknown>[] = []
  const fetch = ((_url: unknown, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)))
    const next = replies.shift()
    if (!next) return Promise.reject(new Error('no scripted reply left'))
    if (next instanceof Error) return Promise.reject(next)
    return Promise.resolve(new Response(JSON.stringify(next), { status: 200, headers: { 'content-type': 'application/json' } }))
  }) as typeof globalThis.fetch
  return { fetch, bodies }
}

export const toolUse = (name: string, input: unknown, id = `tu-${name}`) => ({ type: 'tool_use', id, name, input })
export const text = (t: string) => ({ type: 'text', text: t })
