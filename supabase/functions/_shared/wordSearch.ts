// Search by separate words, shared by the chat (symphony-agent) and the
// connector (symphony-tools). A question like "where are the Bo profile
// drafts?" is rarely one phrase in a title: its words sit across the title,
// the notes and the file path. Every read goes through the caller's own
// client, so row-level security (and the wall's fence) decide what is seen.

/** Words that say nothing about what is being looked for. */
const FILLER = new Set(('a an and any about are at be can did do does find for from get give go had has have how i in is it its ' +
  'look me my of on or our please search show tell that the their there these this those to up was we were what when where which who why will with you your ' +
  'note notes task tasks').split(' '))

/** Enough to tell things apart without a query per word of a long question. */
const MAX_TERMS = 6
/** PostgREST returns no more than this. */
export const SEARCH_POOL = 1000

/** A term is the forms of one word any of which counts: stories → story, storie. */
export type Term = string[]

function forms(word: string): Term {
  if (word.length <= 3 || !word.endsWith('s') || word.endsWith('ss')) return [word]
  if (word.endsWith('ies')) return [`${word.slice(0, -3)}y`, word.slice(0, -1)]
  if (/(x|z|ch|sh|ss)es$/.test(word)) return [word.slice(0, -2)]
  return [word.slice(0, -1)]
}

/** The words worth searching for. Letters and digits only, so a term is safe
 *  inside a PostgREST filter, a LIKE pattern and a regular expression. */
export function searchTerms(query: string): Term[] {
  const words = [...new Set(query.normalize('NFC').toLowerCase().replace(/['’]s\b/g, '').match(/[\p{L}\p{N}]+/gu) ?? [])]
  const telling = words.filter((w) => w.length > 1 && !FILLER.has(w))
  return (telling.length ? telling : words).slice(0, MAX_TERMS).map(forms)
}

/** An or() filter: any word, in any of these columns. */
export const anyWordFilter = (terms: Term[], columns: string[]) =>
  terms.flat().flatMap((w) => columns.map((c) => `${c}.ilike.%${w}%`)).join(',')

/** Where a term sits in a text: 2 at the start of a word, 1 inside one, 0 nowhere. */
function place(text: string, term: Term): 0 | 1 | 2 {
  let best: 0 | 1 = 0
  for (const w of term) {
    for (let i = text.indexOf(w); i > -1; i = text.indexOf(w, i + 1)) {
      if (i === 0 || !/[\p{L}\p{N}]/u.test(text[i - 1])) return 2
      best = 1
    }
  }
  return best
}

/** A word in the title counts most; the same word in the body, less. */
function score(terms: Term[], query: string, title: string, inBody: (term: Term, i: number) => boolean): number {
  const t = title.toLowerCase()
  const words = terms.reduce((sum, term, i) => sum + [0, 1, 3][place(t, term)] + (inBody(term, i) ? 1 : 0), 0)
  const phrase = query.trim().toLowerCase()
  return words && phrase && place(t, [phrase]) === 2 ? words + 3 : words
}

/** Best first, equals in the order given. A row far weaker than the best (one
 *  common word of three) is left out: it is noise beside a real match. */
function bestFirst<T>(rows: T[], scoreOf: (row: T) => number): T[] {
  const scored = rows.map((row) => ({ row, s: scoreOf(row) })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s)
  return scored.filter((r) => r.s * 2 > scored[0].s).map((r) => r.row)
}

/** Order the tasks a search found; open ones come before done or let go at the same score. */
export function rankTasks<T>(rows: T[], query: string): T[] {
  const terms = searchTerms(query)
  if (!terms.length) return rows
  type Task = { title?: string | null; notes?: string | null; completed?: boolean; dismissed_at?: string | null }
  const closed = (r: Task) => Number(!!r.completed || !!r.dismissed_at)
  const openFirst = [...rows].sort((a, b) => closed(a as Task) - closed(b as Task))
  return bestFirst(openFirst, (row) => {
    const { title, notes } = row as Task
    const body = (notes ?? '').toLowerCase()
    return score(terms, query, title ?? '', (term) => place(body, term) > 0)
  })
}

export interface NoteHit { id: string; title: string | null; content: string | null; vault_path: string | null; context: string | null; similarity?: number }

// deno-lint-ignore no-explicit-any
type Db = { from: (table: string) => any }

/** Notes by their words, best first. Bodies are matched in the database and
 *  only the winners' text is read: notes can be long, and there are many. */
export async function searchNotesByWords(db: Db, query: string, limit: number): Promise<NoteHit[]> {
  const terms = searchTerms(query)
  if (!terms.length) return []
  type Head = { id: string; title: string | null; vault_path: string | null; updated_at: string | null }
  const heads = () => db.from('notes').select('id, title, vault_path, updated_at')
  const newest = (q: { order: (c: string, o: { ascending: boolean }) => { limit: (n: number) => unknown } }) =>
    q.order('updated_at', { ascending: false }).limit(SEARCH_POOL) as PromiseLike<{ data: Head[] | null; error: unknown }>
  const [named, ...bodies] = await Promise.all([
    newest(heads().or(anyWordFilter(terms, ['title', 'vault_path']))),
    // \m: at the start of a word, so "art" does not find every "part".
    ...terms.map((term) => newest(heads().filter('content', 'imatch', `\\m(${term.join('|')})`))),
  ])
  for (const r of [named, ...bodies]) if (r.error) throw r.error
  const found = new Map<string, Head>()
  for (const r of [named, ...bodies]) for (const h of r.data ?? []) found.set(h.id, h)
  const inBody = bodies.map((r) => new Set((r.data ?? []).map((h) => h.id)))
  const newestFirst = [...found.values()].sort((a, b) => (b.updated_at ?? '').localeCompare(a.updated_at ?? ''))
  const ids = bestFirst(newestFirst, (h) => score(terms, query, `${h.title ?? ''}\n${h.vault_path ?? ''}`, (_, i) => inBody[i].has(h.id)))
    .slice(0, limit).map((h) => h.id)
  if (!ids.length) return []
  const { data, error } = await db.from('notes').select('id, title, content, vault_path, context').in('id', ids)
  if (error) throw error
  return ((data ?? []) as NoteHit[]).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
}

/** One list from two rankings: what both found first, then each one's best in turn. */
export function mergeHits(a: NoteHit[], b: NoteHit[], limit: number): NoteHit[] {
  const merged = new Map<string, { hit: NoteHit; s: number }>()
  for (const list of [a, b]) {
    list.forEach((hit, i) => {
      const had = merged.get(hit.id)
      merged.set(hit.id, { hit: { ...had?.hit, ...hit }, s: (had?.s ?? 0) + 1 / (10 + i) })
    })
  }
  return [...merged.values()].sort((x, y) => y.s - x.s).slice(0, limit).map((m) => m.hit)
}
