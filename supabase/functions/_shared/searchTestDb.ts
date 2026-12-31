// A small in-memory stand-in for the PostgREST calls the searches make, for
// tests. Filters are really applied (and combined with AND, as PostgREST
// does), so a test sees which rows a search finds, not just what it asked for.
type Row = Record<string, unknown>
type Test = (r: Row) => boolean

const like = (value: unknown, pattern: string) => {
  const inner = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '[\\s\\S]*')
  return typeof value === 'string' && new RegExp(`^${inner}$`, 'i').test(value)
}
const imatch = (value: unknown, pattern: string) =>
  typeof value === 'string' && new RegExp(pattern.replace(/\\m/g, '\\b(?=\\w)'), 'i').test(value)

export function searchDb(tables: Record<string, Row[]>, rpc: (name: string, args: unknown) => unknown = () => ({ data: [], error: null })) {
  const selects: { table: string; cols: string }[] = []
  const from = (table: string) => {
    const tests: Test[] = []
    let max = Infinity
    const rows = () => (tables[table] ?? []).filter((r) => tests.every((t) => t(r))).slice(0, max)
    const q: Record<string, unknown> = {
      select(cols: string) { selects.push({ table, cols }); return q },
      eq(c: string, v: unknown) { tests.push((r) => r[c] === v); return q },
      in(c: string, v: unknown[]) { tests.push((r) => v.includes(r[c])); return q },
      is(c: string, v: unknown) { tests.push((r) => (r[c] ?? null) === v); return q },
      ilike(c: string, p: string) { tests.push((r) => like(r[c], p)); return q },
      filter(c: string, op: string, p: string) {
        if (op !== 'imatch') throw new Error(`searchDb: ${op} not supported`)
        tests.push((r) => imatch(r[c], p)); return q
      },
      or(expr: string) {
        const any = expr.split(',').map((part): Test => {
          const [c, op, ...rest] = part.split('.')
          if (op !== 'ilike') throw new Error(`searchDb: ${op} not supported in or()`)
          return (r) => like(r[c], rest.join('.'))
        })
        tests.push((r) => any.some((t) => t(r))); return q
      },
      limit(n: number) { max = n; return q },
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      single: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve({ data: rows(), error: null }).then(resolve, reject),
    }
    for (const m of ['order', 'gte', 'lte', 'lt', 'gt', 'neq', 'not']) q[m] = () => q
    return q
  }
  return { from, rpc: async (name: string, args: unknown) => rpc(name, args), selects }
}

/** Made-up rows in the shape of the reported miss: the task's title has two of
 *  the words, its notes the third; the note's title has one, its path another. */
export const TASKS: Row[] = [
  { id: 't-old', title: 'Ask Bo about the ladder', notes: null, completed: true, context: 'family', dismissed_at: null },
  { id: 't-draft', title: 'Finish Bo draft', notes: 'The draft is written. Where: outputs/newsletter-bo-larkin-profile.md', completed: false, context: 'personal', dismissed_at: null },
  { id: 't-other', title: 'Draft the budget', notes: null, completed: false, context: 'personal', dismissed_at: null },
  { id: 't-unrelated', title: 'Buy milk', notes: null, completed: false, context: 'family', dismissed_at: null },
]
export const NOTES: Row[] = [
  { id: 'n-log', title: 'Session log', content: 'Talked about a profile page, a draft and what Bo said.', vault_path: 'daily/log.md', context: null, updated_at: '2026-12-20' },
  { id: 'n-profile', title: 'A Lucky Break: Bo Larkin on Saturday Kickball', content: 'Something good is happening on our street.', vault_path: 'outputs/newsletter-bo-larkin-profile.md', context: 'personal', updated_at: '2026-12-09' },
  { id: 'n-unrelated', title: 'Paint colors', content: 'Blue for the porch.', vault_path: null, context: 'family', updated_at: '2026-12-01' },
]
