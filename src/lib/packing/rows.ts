import type { List } from '@/types/list'

/** A packing row as stored. `text` is exactly what the kitchen's plain Lists
 *  screen shows, so the packer's name lives there: "Sam — Rain jacket". */
export interface StoredRow {
  id: string
  text: string
  note: string | null
  completed: boolean
  sort_order?: number
}

export interface PackingRow {
  id: string
  /** Who packs it; '' when nobody has it yet. */
  who: string
  /** The item without the packer's name. */
  item: string
  completed: boolean
  stored: StoredRow
}

const TAG = 'Packing · '
const DASH = ' — '

export const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

const noteOwner = (note: string | null) => (note?.startsWith(TAG) ? note.slice(TAG.length) : '')

/** The visible text wins over the hidden note: someone editing "Sam — Socks"
 *  to "Alex — Socks" on the kitchen screen has reassigned it. */
export function readRow(stored: StoredRow, names: string[]): PackingRow {
  const tagged = noteOwner(stored.note)
  const at = stored.text.indexOf(DASH)
  const prefix = at > 0 ? stored.text.slice(0, at).trim() : ''
  const named = [...names, tagged].find((name) => name && sameText(name, prefix))
  return {
    id: stored.id,
    who: named ?? tagged,
    item: named ? stored.text.slice(at + DASH.length).trim() : stored.text,
    completed: stored.completed,
    stored,
  }
}

/** The columns to save. A note somebody wrote themselves is left alone. */
export function writeRow(who: string, item: string, note: string | null = null) {
  return {
    text: who ? who + DASH + item : item,
    note: note && !noteOwner(note) ? note : who ? TAG + who : null,
  }
}

/** When each child has a "Tablet", handing one to a parent must still say
 *  whose it is: "Alex — Sam’s Tablet". Handing it back drops the reminder. */
export function reassignedItem(row: PackingRow, to: string, rows: PackingRow[]) {
  const own = to + '’s '
  if (to && row.item.toLowerCase().startsWith(own.toLowerCase())) return row.item.slice(own.length)
  const twin = rows.some((r) => r.id !== row.id && r.who !== row.who && sameText(r.item, row.item))
  return row.who && twin ? row.who + '’s ' + row.item : row.item
}

/** Only a list the whole family can see: never a private one, or one hidden
 *  from somebody, on a shared screen. */
export function isFamilyPackingList(list: List) {
  return list.visibility === 'family' && list.category === 'travel' && !list.hiddenFrom?.length && /\bpacking\b/i.test(list.title)
}

/** The last trip's list, as evidence of what the household owns. */
export function previousPackingList(lists: List[], current?: string) {
  return lists
    .filter((l) => l.id !== current && isFamilyPackingList(l))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]
}

export const isGear = (text: string) =>
  /charg|cable|plug|adapter|power|brick|hub|laptop|macbook|ipad|tablet|kindle|phone|watch|airpods|camera|console/i.test(text)
