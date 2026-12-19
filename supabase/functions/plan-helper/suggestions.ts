// Suggestion rules for the plan-helper function: validate the model's output,
// decide each suggestion's privacy scope, and merge a run into the holding table.
// Pure TypeScript, no I/O.

export type Part = 'there' | 'stay' | 'eat' | 'todo' | 'people' | 'before' | 'away' | 'packing'
export type Kind = 'needs_you' | 'idea' | 'checklist' | 'note'
export type Scope = 'individual' | 'couple' | 'compound'
export type Source = {
  id: string
  table: 'tasks' | 'notes' | 'lists' | 'school_messages' | 'routines' | 'web'
  label: string
  date?: string
  scope?: Scope
}
export type Action =
  | { kind: 'move_task'; taskId: string; to: string; label: string }
  | { kind: 'set_hotel'; label: string }
  | { kind: 'ack'; label: string }
export type ChecklistGroup = { name: string; private?: boolean; items: { text: string; tag?: string }[] }
export type Incoming = {
  key: string
  part: Part
  kind: Kind
  title: string
  why?: string
  fit?: string
  link?: string
  sources: Source[]
  actions?: Action[]
  groups?: ChecklistGroup[]
  private?: boolean
}
export type Row = {
  key: string
  part: Part
  kind: Kind
  scope: Scope
  payload: Omit<Incoming, 'key' | 'part' | 'kind' | 'private'>
}

export const MAX_IDEAS_PER_PART = 3
const PARTS: Part[] = ['there', 'stay', 'eat', 'todo', 'people', 'before', 'away', 'packing']
const KINDS: Kind[] = ['needs_you', 'idea', 'checklist', 'note']
const TABLES = ['tasks', 'notes', 'lists', 'school_messages', 'routines', 'web']
const SCOPES = ['individual', 'couple', 'compound']
const PROTECTED = new Set(['kept', 'dropped', 'done'])
/** The key suffix of a checklist's private half (toRows); the model may not use it. */
export const PRIVATE_SUFFIX = ':private'

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

function cleanSources(raw: unknown): Source[] {
  if (!Array.isArray(raw)) return []
  const out: Source[] = []
  for (const s of raw) {
    if (!isObj(s)) continue
    const id = str(s.id)
    const label = str(s.label)
    if (!id || !label || typeof s.table !== 'string' || !TABLES.includes(s.table)) continue
    const src: Source = { id, table: s.table as Source['table'], label }
    if (str(s.date)) src.date = str(s.date)
    if (typeof s.scope === 'string' && SCOPES.includes(s.scope)) src.scope = s.scope as Scope
    out.push(src)
  }
  return out
}

export function cleanGroups(raw: unknown): ChecklistGroup[] {
  if (!Array.isArray(raw)) return []
  const out: ChecklistGroup[] = []
  for (const g of raw) {
    if (!isObj(g) || !Array.isArray(g.items)) continue
    const items: ChecklistGroup['items'] = []
    for (const it of g.items) {
      if (!isObj(it) || !str(it.text)) continue
      items.push(str(it.tag) ? { text: str(it.text), tag: str(it.tag) } : { text: str(it.text) })
    }
    if (items.length === 0) continue
    const group: ChecklistGroup = { name: str(g.name) || 'Items', items }
    if (g.private === true) group.private = true
    out.push(group)
  }
  return out
}

function cleanActions(raw: unknown): Action[] {
  if (!Array.isArray(raw)) return []
  const out: Action[] = []
  for (const a of raw) {
    if (!isObj(a) || !str(a.label)) continue
    const label = str(a.label)
    if (a.kind === 'move_task' && str(a.taskId) && str(a.to)) out.push({ kind: 'move_task', taskId: str(a.taskId), to: str(a.to), label })
    else if (a.kind === 'set_hotel') out.push({ kind: 'set_hotel', label })
    else if (a.kind === 'ack') out.push({ kind: 'ack', label })
  }
  return out
}

/** Check the model's suggestions. Accepts an array, or an object with an `items` array. */
export function validate(raw: unknown): { items: Incoming[]; dropped: string[] } {
  const list = Array.isArray(raw) ? raw : isObj(raw) && Array.isArray(raw.items) ? raw.items : []
  const items: Incoming[] = []
  const dropped: string[] = []
  const ideasPerPart = new Map<string, number>()
  const seenKeys = new Set<string>()

  list.forEach((r, i) => {
    if (!isObj(r)) {
      dropped.push(`item ${i}: not an object`)
      return
    }
    const key = str(r.key) || `item ${i}`
    if (!str(r.key)) return void dropped.push(`${key}: missing key`)
    if (seenKeys.has(key)) return void dropped.push(`${key}: duplicate key`)
    if (key.endsWith(PRIVATE_SUFFIX)) return void dropped.push(`${key}: ${PRIVATE_SUFFIX} keys are reserved`)
    if (typeof r.part !== 'string' || !PARTS.includes(r.part as Part)) return void dropped.push(`${key}: unknown part`)
    if (typeof r.kind !== 'string' || !KINDS.includes(r.kind as Kind)) return void dropped.push(`${key}: unknown kind`)
    const part = r.part as Part
    const kind = r.kind as Kind
    const title = str(r.title)
    const sources = cleanSources(r.sources)
    const groups = cleanGroups(r.groups)

    if ((kind === 'needs_you' || kind === 'note' || kind === 'idea') && !title) return void dropped.push(`${key}: no title`)
    if (kind === 'idea') {
      if (!str(r.why)) return void dropped.push(`${key}: idea has no why`)
      if (sources.length === 0) return void dropped.push(`${key}: idea has no sources`)
      const n = ideasPerPart.get(part) ?? 0
      if (n >= MAX_IDEAS_PER_PART) return void dropped.push(`${key}: more than ${MAX_IDEAS_PER_PART} ideas for ${part}`)
      ideasPerPart.set(part, n + 1)
    }
    if (kind === 'checklist' && groups.length === 0) return void dropped.push(`${key}: checklist has no items`)

    const item: Incoming = { key, part, kind, title, sources }
    if (str(r.why)) item.why = str(r.why)
    if (str(r.fit)) item.fit = str(r.fit)
    if (str(r.link)) item.link = str(r.link)
    const actions = cleanActions(r.actions)
    if (actions.length) item.actions = actions
    if (kind === 'checklist') item.groups = groups
    if (r.private === true) item.private = true
    seenKeys.add(key)
    items.push(item)
  })
  return { items, dropped }
}

/** The scope of a checklist's private half: always private to the person. */
export function privateHalfScope(): Scope {
  return 'individual'
}

/** Private if any source is individual or the model marked it private; else the trip's scope. */
export function scopeFor(item: Incoming, tripScope: Scope): Scope {
  if (item.private === true) return 'individual'
  if (item.sources.some((s) => s.scope === 'individual')) return 'individual'
  return tripScope
}

function payloadOf(item: Incoming, groups?: ChecklistGroup[]): Row['payload'] {
  const { key: _k, part: _p, kind: _kind, private: _pr, ...rest } = item
  return groups ? { ...rest, groups } : rest
}

/** Turn suggestions into rows; a checklist's private groups get their own individual row (key + ':private'). */
export function toRows(items: Incoming[], tripScope: Scope): Row[] {
  const rows: Row[] = []
  for (const item of items) {
    const scope = scopeFor(item, tripScope)
    const groups = item.groups
    if (item.kind === 'checklist' && groups && scope !== 'individual' && groups.some((g) => g.private)) {
      const priv = groups.filter((g) => g.private)
      const shared = groups.filter((g) => !g.private)
      if (shared.length) rows.push({ key: item.key, part: item.part, kind: item.kind, scope, payload: payloadOf(item, shared) })
      rows.push({ key: `${item.key}${PRIVATE_SUFFIX}`, part: item.part, kind: item.kind, scope: privateHalfScope(), payload: payloadOf(item, priv) })
    } else {
      rows.push({ key: item.key, part: item.part, kind: item.kind, scope, payload: payloadOf(item) })
    }
  }
  return rows
}

/** A row's sharing identity, as the database's generated share_key column
 *  (20261219130000): a private row is keyed by its owner, a shared row by the household. */
export function shareKey(scope: string, ownerId: string): string {
  return scope === 'individual' ? ownerId : 'household'
}

/** A title compared loosely: case, punctuation and spacing don't count. */
const looseTitle = (v: unknown) => (typeof v === 'string' ? v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() : '')

/** Merge a run into what is stored, on the row identity (task, share_key, key).
 *  Rows the person has kept, dropped or done are never touched, and a new
 *  idea, note or needs-you whose title matches one of them is not written
 *  again under a drifted key. Incoming rows belong to `userId`; an existing
 *  row's owner is its user_id when given. Only the caller's own private rows
 *  can be removed, never another member's. */
export function mergeRun(
  existing: { key: string; scope: string; status: string; user_id?: string; kind?: string; payload?: Record<string, unknown> | null }[],
  incoming: Row[],
  userId: string,
): { upsert: Row[]; removeKeys: { key: string; scope: string; shareKey: string }[] } {
  const id = (k: string, share: string) => `${share}\u0000${k}`
  const shareOf = (e: { scope: string; user_id?: string }) => shareKey(e.scope, e.user_id ?? userId)
  const settled = existing.filter((e) => PROTECTED.has(e.status))
  const protectedIds = new Set(settled.map((e) => id(e.key, shareOf(e))))
  const protectedTitles = new Set(settled.filter((e) => e.kind !== 'checklist').map((e) => looseTitle(e.payload?.title)).filter(Boolean))
  const incomingIds = new Set(incoming.map((r) => id(r.key, shareKey(r.scope, userId))))
  const upsert = incoming.filter((r) => !protectedIds.has(id(r.key, shareKey(r.scope, userId))))
    .filter((r) => r.kind === 'checklist' || !protectedTitles.has(looseTitle(r.payload.title)))
  const removeKeys = existing
    .filter((e) => e.status === 'open' && !incomingIds.has(id(e.key, shareOf(e))))
    .filter((e) => shareOf(e) === 'household' || shareOf(e) === userId)
    .map((e) => ({ key: e.key, scope: e.scope, shareKey: shareOf(e) }))
  return { upsert, removeKeys }
}
