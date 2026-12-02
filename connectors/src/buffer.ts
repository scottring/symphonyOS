import { readFileSync, renameSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import type { ConnectorMessage } from './types.ts'

/** Two buffered messages are the same message when their ids match, or when
 * they say the same thing from the same sender at the same moment — which
 * also catches an id-less copy left from before ClassDojo carried ids. */
function keysOf(m: ConnectorMessage): string[] {
  const content = `at:${m.timestamp.getTime()}|${m.sender}|${m.text}`
  return m.id ? [`id:${m.id}`, content] : [content]
}

/** Keep the first of each message, in order. */
function unique(list: ConnectorMessage[]): ConnectorMessage[] {
  const seen = new Set<string>()
  return list.filter((m) => {
    const keys = keysOf(m)
    if (keys.some((k) => seen.has(k))) return false
    for (const k of keys) seen.add(k)
    return true
  })
}

/** Messages accumulate here between flush ticks.
 *
 * Kept on the volume as well as in memory (2026-11-11): WhatsApp keeps no
 * history this worker can re-read, so a restart used to lose every message
 * collected since the last 5pm run. With a file, the buffer survives a
 * restart, a crash and a deploy. Without one (tests), memory only.
 *
 * A message is kept once: by its id where it has one (the history WhatsApp
 * sends on a fresh link overlaps what arrived live), otherwise by when, who
 * and what. 2026-12-02: id-less ClassDojo posts re-pulled on every retry
 * piled up as 2,100 copies of ~30 posts. */
export class MessageBuffer {
  private readonly bySource = new Map<string, ConnectorMessage[]>()
  private readonly filePath: string | null

  constructor(filePath: string | null = null) {
    this.filePath = filePath
  }

  /** Read what a previous run left; a missing or broken file is an empty buffer. */
  load(): void {
    if (!this.filePath) return
    try {
      const raw = JSON.parse(readFileSync(this.filePath, 'utf8')) as Record<string, (Omit<ConnectorMessage, 'timestamp'> & { timestamp: string })[]>
      for (const [key, list] of Object.entries(raw)) {
        this.bySource.set(key, unique(list.map((m) => ({ ...m, timestamp: new Date(m.timestamp) }))))
      }
    } catch {
      // First boot, or a file cut short: start empty.
    }
  }

  add(sourceKey: string, message: ConnectorMessage): boolean {
    const list = this.bySource.get(sourceKey)
    const keys = new Set(keysOf(message))
    if (list?.some((m) => keysOf(m).some((k) => keys.has(k)))) return false
    if (list) list.push(message)
    else this.bySource.set(sourceKey, [message])
    this.save()
    return true
  }

  drain(sourceKey: string): ConnectorMessage[] {
    const list = this.bySource.get(sourceKey) ?? []
    this.bySource.delete(sourceKey)
    this.save()
    return list
  }

  /** A copy of what is waiting for a source, left in place. */
  peek(sourceKey: string): ConnectorMessage[] {
    return [...(this.bySource.get(sourceKey) ?? [])]
  }

  /** Drop exactly these messages (once stored elsewhere), keeping anything
   * that arrived while they were being stored. */
  discard(sourceKey: string, messages: ConnectorMessage[]): void {
    const gone = new Set(messages.flatMap(keysOf))
    const list = this.bySource.get(sourceKey)
    if (!list) return
    const left = list.filter((m) => !keysOf(m).some((k) => gone.has(k)))
    if (left.length) this.bySource.set(sourceKey, left)
    else this.bySource.delete(sourceKey)
    this.save()
  }

  /** Put a failed batch back at the FRONT, so time order survives a retry. */
  restore(sourceKey: string, messages: ConnectorMessage[]): void {
    if (messages.length === 0) return
    const current = this.bySource.get(sourceKey) ?? []
    this.bySource.set(sourceKey, unique([...messages, ...current]))
    this.save()
  }

  keys(): string[] {
    return [...this.bySource.keys()]
  }

  /** Written whole to a temp file and renamed over, so a crash mid-write
   * leaves the previous buffer, never half of one. */
  private save(): void {
    if (!this.filePath) return
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      const tmp = `${this.filePath}.tmp`
      writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.bySource)), 'utf8')
      renameSync(tmp, this.filePath)
    } catch (e) {
      console.error('buffer: saving to disk failed; it is still in memory:', e)
    }
  }
}
