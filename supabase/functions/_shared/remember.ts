// "What Symphony knows": the standing facts a person has told Symphony ("Gary
// is Mom's husband, family"; "trips go in Travel"). One private note per
// person, a line per fact; the room guess reads it every time.
// The one call used here, so the agent's client and the connector's both fit.
// deno-lint-ignore no-explicit-any
type Db = { from: (table: string) => any }

export const REMEMBER_TITLE = 'What Symphony knows'
const MAX_FACT = 300
export const MAX_KNOWN = 3000

/** The note's lines, newest kept when it runs long. Empty when there is none. */
export async function readKnown(db: Db, userId: string): Promise<string> {
  const { data } = await db.from('notes').select('content')
    .eq('user_id', userId).eq('title', REMEMBER_TITLE)
    .order('updated_at', { ascending: false }).limit(1).maybeSingle()
  const text = typeof data?.content === 'string' ? data.content.trim() : ''
  return text.length > MAX_KNOWN ? text.slice(-MAX_KNOWN) : text
}

/** Adds one fact as a line ("- Gary is family"), making the note if needed. Private to its owner. */
export async function remember(db: Db, userId: string, fact: string): Promise<{ ok: true; known: string } | { ok: false; error: string }> {
  const line = fact.replace(/\s+/g, ' ').trim().replace(/^[-*]\s*/, '').slice(0, MAX_FACT)
  if (!line) return { ok: false, error: 'Nothing to remember' }
  const { data: note } = await db.from('notes').select('id, content')
    .eq('user_id', userId).eq('title', REMEMBER_TITLE)
    .order('updated_at', { ascending: false }).limit(1).maybeSingle()
  const content = addLine(typeof note?.content === 'string' ? note.content : '', line)
  const { data: changed, error } = note
    ? await db.from('notes').update({ content, updated_at: new Date().toISOString() }).eq('id', note.id).select('id')
    : await db.from('notes').insert({
      title: REMEMBER_TITLE, content, type: 'general', source: 'assistant', user_id: userId, // no context: private to its owner
    })
  if (error) return { ok: false, error: error.message }
  if (note && (!Array.isArray(changed) || changed.length === 0)) return { ok: false, error: 'Could not update the note' }
  return { ok: true, known: content }
}

/** The note with one more line; the same fact twice is kept once. */
export function addLine(content: string, line: string): string {
  const lines = content.split('\n').map((l) => l.trim()).filter(Boolean)
  const key = (l: string) => l.replace(/^[-*]\s*/, '').toLowerCase()
  if (lines.some((l) => key(l) === line.toLowerCase())) return lines.join('\n')
  return [...lines, `- ${line}`].join('\n')
}

export const HOUSEHOLD_TITLE = 'What our household knows'

/** The household note is shared with the whole household. */
function householdScope(): 'compound' {
  return 'compound'
}

/** Every visible household note's lines, merged and de-duplicated, newest kept when long. */
export async function readHousehold(db: Db): Promise<string> {
  const { data } = await db.from('notes').select('content')
    .eq('scope', 'compound').eq('title', HOUSEHOLD_TITLE)
    .order('created_at', { ascending: true })
  let merged = ''
  for (const row of Array.isArray(data) ? data : []) {
    if (typeof row?.content !== 'string') continue
    for (const l of row.content.split('\n')) {
      const line = l.trim().replace(/^[-*]\s*/, '')
      if (line) merged = addLine(merged, line)
    }
  }
  return merged.length > MAX_KNOWN ? merged.slice(-MAX_KNOWN) : merged
}

/** Adds a family fact to the shared household note (the oldest visible one), making it if needed. */
export async function rememberHousehold(db: Db, userId: string, fact: string): Promise<{ ok: true; known: string } | { ok: false; error: string }> {
  const line = fact.replace(/\s+/g, ' ').trim().replace(/^[-*]\s*/, '').slice(0, MAX_FACT)
  if (!line) return { ok: false, error: 'Nothing to remember' }
  const { data: note } = await db.from('notes').select('id, content')
    .eq('scope', 'compound').eq('title', HOUSEHOLD_TITLE)
    .order('created_at', { ascending: true }).limit(1).maybeSingle()
  const content = addLine(typeof note?.content === 'string' ? note.content : '', line)
  const { data: changed, error } = note
    ? await db.from('notes').update({ content, updated_at: new Date().toISOString() }).eq('id', note.id).select('id')
    : await db.from('notes').insert({
      title: HOUSEHOLD_TITLE, content, type: 'general', source: 'assistant', scope: householdScope(), user_id: userId,
    })
  if (error) return { ok: false, error: error.message }
  if (note && (!Array.isArray(changed) || changed.length === 0)) return { ok: false, error: 'Could not update the note' }
  return { ok: true, known: content }
}

/** Both memory layers for a prompt: "Household:" then "You:", leaving out an empty one. */
export async function readKnownFor(db: Db, userId: string): Promise<string> {
  const [household, mine] = await Promise.all([readHousehold(db), readKnown(db, userId)])
  const parts: string[] = []
  if (household) parts.push(`Household:\n${household}`)
  if (mine) parts.push(`You:\n${mine}`)
  return parts.join('\n')
}
