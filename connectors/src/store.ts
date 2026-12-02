// Every school message the worker collects goes into Symphony
// (school_feed_messages), where the laptop's school digest reads it (spec
// docs/superpowers/specs/2026-12-02-school-digest-on-mac-design.md).
//
// Runs every tick. Re-sending a message is a no-op: (source_key, message_key)
// is unique and the upsert ignores duplicates. In 'table' mode a stored
// message leaves the buffer and its source's high-water mark moves past it;
// in 'both' mode the buffer is left for the 5pm email, which drains it and
// moves the marks as it always has.
import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import type { MessageBuffer } from './buffer.ts'
import type { HighWaterStore } from './highWater.ts'
import type { Config, ConnectorMessage, WatchedSource } from './types.ts'

type InsertClient = {
  from: (t: string) => { upsert: (rows: unknown[], o: unknown) => PromiseLike<{ error: unknown }> }
}

/** The source's own id where it has one, else a hash of when, who and what —
 * the same identity the buffer dedupes by. */
export function messageKey(m: ConnectorMessage): string {
  if (m.id) return `id:${m.id}`
  return `hash:${createHash('sha256').update(`at:${m.timestamp.getTime()}|${m.sender}|${m.text}`).digest('hex')}`
}

export async function storeMessages(i: {
  buffer: MessageBuffer
  sources: WatchedSource[]
  config: Config
  highWater: Pick<HighWaterStore, 'set'>
  householdId: string
  client?: InsertClient
  /** Keys already stored by this process, so a 'both'-mode buffer is not re-sent every tick. */
  seen?: Set<string>
}): Promise<{ stored: number; failed: boolean }> {
  const batches = i.sources
    .map((source) => ({ source, messages: i.buffer.peek(source.sourceKey).filter((m) => !i.seen?.has(`${source.sourceKey}|${messageKey(m)}`)) }))
    .filter((b) => b.messages.length > 0)
  if (batches.length === 0) return { stored: 0, failed: false }

  const rows = batches.flatMap(({ source, messages }) => messages.map((m) => ({
    household_id: i.householdId,
    user_id: i.config.userId,
    connector: source.connector,
    source_key: source.sourceKey,
    source_label: source.sourceLabel,
    message_key: messageKey(m),
    sent_at: m.timestamp.toISOString(),
    sender: m.sender,
    text: m.text,
  })))
  const db = i.client ?? (createClient(i.config.supabaseUrl, i.config.serviceRoleKey) as unknown as InsertClient)
  const { error } = await db.from('school_feed_messages').upsert(rows, { onConflict: 'source_key,message_key', ignoreDuplicates: true })
  if (error) {
    console.error('store: saving school messages failed; they stay in the buffer:', error)
    return { stored: 0, failed: true }
  }

  for (const { source, messages } of batches) {
    for (const m of messages) i.seen?.add(`${source.sourceKey}|${messageKey(m)}`)
    if (i.config.digestMode === 'table') {
      i.buffer.discard(source.sourceKey, messages)
      const newest = messages.reduce((a, m) => (m.timestamp > a ? m.timestamp : a), messages[0]!.timestamp)
      await i.highWater.set(source.sourceKey, newest)
    }
  }
  console.log(`store: ${rows.length} school message(s) saved`)
  return { stored: rows.length, failed: false }
}
