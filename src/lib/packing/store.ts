import { supabase } from '@/lib/supabase'
import type { Change } from './changes'
import type { StoredRow } from './rows'

/** `moved`: someone else changed or removed the row first, so nothing was written. */
export type Saved = 'saved' | 'moved' | 'failed'

/** Null when the list is gone or no longer shared with this person. */
export async function loadPackingRows(listId: string): Promise<StoredRow[] | null> {
  const [list, items] = await Promise.all([
    supabase.from('lists').select('id,hidden_from').eq('id', listId).eq('visibility', 'family').eq('category', 'travel').maybeSingle(),
    supabase.from('list_items').select('id,text,note,completed,sort_order').eq('list_id', listId).order('sort_order').order('created_at'),
  ])
  if (list.error || items.error) throw list.error ?? items.error
  return list.data && !list.data.hidden_from?.length ? (items.data as StoredRow[]) : null
}

export async function savePackingChange(listId: string, userId: string, { before, after }: Change): Promise<Saved> {
  const table = supabase.from('list_items')
  try {
    if (!before && after) {
      const { error } = await table.insert({
        ...after, list_id: listId, user_id: userId, completed_at: after.completed ? new Date().toISOString() : null,
      })
      return error ? 'failed' : 'saved'
    }
    if (!before) return 'saved'
    // Matching on the text we last saw keeps a stale screen from overwriting
    // an edit made in the kitchen.
    if (!after) {
      const { data, error } = await table.delete().eq('id', before.id).eq('list_id', listId).eq('text', before.text).select('id')
      return error ? 'failed' : data.length ? 'saved' : 'moved'
    }
    const fields: Record<string, unknown> = {}
    if (after.text !== before.text) fields.text = after.text
    if (after.note !== before.note) fields.note = after.note
    if (after.completed !== before.completed) {
      fields.completed = after.completed
      fields.completed_at = after.completed ? new Date().toISOString() : null
    }
    if (!Object.keys(fields).length) return 'saved'
    const { data, error } = await table.update(fields).eq('id', before.id).eq('list_id', listId).eq('text', before.text).select('id')
    return error ? 'failed' : data.length ? 'saved' : 'moved'
  } catch {
    return 'failed'
  }
}

/** Safe to repeat: rows already sent keep their ids and are skipped. */
export async function sendPackingRows(listId: string, userId: string, rows: StoredRow[]) {
  const { error } = await supabase.from('list_items').upsert(
    rows.map((r, i) => ({
      id: r.id, text: r.text, note: r.note, completed: r.completed, sort_order: i,
      list_id: listId, user_id: userId, completed_at: r.completed ? new Date().toISOString() : null,
    })),
    { onConflict: 'id', ignoreDuplicates: true },
  )
  return !error
}
