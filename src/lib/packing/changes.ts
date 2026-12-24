import { reassignedItem, sameText, writeRow, type PackingRow, type StoredRow } from './rows'

/** One saved step. `before` null adds a row; `after` null removes it. Kept as
 *  whole rows so Undo is the same step backwards. */
export interface Change {
  before: StoredRow | null
  after: StoredRow | null
  label: string
}

export const undo = (change: Change): Change => ({ before: change.after, after: change.before, label: change.label })

const named = (who: string, item: string) => (who ? item + ' · ' + who : item)

export const checked = (row: PackingRow, completed: boolean): Change => ({
  before: row.stored,
  after: { ...row.stored, completed },
  label: (completed ? 'Packed: ' : 'Not packed: ') + named(row.who, row.item),
})

export const removed = (row: PackingRow): Change => ({ before: row.stored, after: null, label: 'Remove ' + named(row.who, row.item) })

export const assigned = (row: PackingRow, who: string, rows: PackingRow[]): Change => {
  const item = reassignedItem(row, who, rows)
  return {
    before: row.stored,
    after: { ...row.stored, ...writeRow(who, item, row.stored.note) },
    label: who ? who + ' packs ' + item : 'Anyone packs ' + item,
  }
}

export const renamed = (row: PackingRow, item: string): Change => ({
  before: row.stored,
  after: { ...row.stored, ...writeRow(row.who, item, row.stored.note) },
  label: 'Change ' + named(row.who, row.item) + ' to ' + item,
})

/** Adds, without repeating what is there. An item nobody has yet is given to
 *  the person instead of being listed twice. */
export function added(items: string[], who: string, rows: PackingRow[]): Change[] {
  const changes: Change[] = []
  const taken = rows.filter((r) => r.who === who).map((r) => r.item)
  let sort = Math.max(-1, ...rows.map((r) => r.stored.sort_order ?? 0))
  for (const raw of items) {
    const item = raw.trim()
    if (!item || taken.some((t) => sameText(t, item))) continue
    taken.push(item)
    const loose = who && rows.find((r) => !r.who && sameText(r.item, item))
    if (loose) changes.push(assigned(loose, who, rows))
    else changes.push({
      before: null,
      after: { id: crypto.randomUUID(), ...writeRow(who, item), completed: false, sort_order: ++sort },
      label: 'Add ' + named(who, item),
    })
  }
  return changes
}

/** Hermes only proposes. Each proposal must point at a row that was on the
 *  list it was shown, or name a real person; anything else is dropped. */
export function proposed(raw: unknown, shown: PackingRow[], names: string[]): Change[] {
  if (!Array.isArray(raw)) return []
  const changes: Change[] = []
  const touched = new Set<string>()
  for (const p of raw.slice(0, 20) as Record<string, unknown>[]) {
    if (!p || typeof p !== 'object') continue
    const item = typeof p.item === 'string' ? p.item.trim().slice(0, 120) : ''
    const who = typeof p.who === 'string' ? (p.who ? names.find((n) => sameText(n, p.who as string)) : '') : undefined
    if (p.action === 'add') {
      if (item && (p.who === undefined || p.who === null || who !== undefined)) {
        const fresh = added([item], who ?? '', shown).filter((c) => !changes.some((x) => sameText(x.after?.text ?? '', c.after?.text ?? '')) && !(c.before && touched.has(c.before.id)))
        fresh.forEach((c) => c.before && touched.add(c.before.id))
        changes.push(...fresh)
      }
      continue
    }
    const row = typeof p.ref === 'number' ? shown[p.ref - 1] : undefined
    if (!row || touched.has(row.id)) continue
    const change =
      p.action === 'remove' ? removed(row)
      : p.action === 'check' && !row.completed ? checked(row, true)
      : p.action === 'uncheck' && row.completed ? checked(row, false)
      : p.action === 'assign' && who !== undefined && who !== row.who ? assigned(row, who, shown)
      : p.action === 'rename' && item && !sameText(item, row.item) ? renamed(row, item)
      : null
    if (!change) continue
    touched.add(row.id)
    changes.push(change)
  }
  return changes
}
