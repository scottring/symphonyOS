import { describe, it, expect, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { MessageBuffer } from './buffer'
import { messageKey, storeMessages } from './store'
import type { Config, WatchedSource } from './types'

const config = { userId: 'u-1', supabaseUrl: 'x', serviceRoleKey: 'k', digestMode: 'table' } as unknown as Config
const sources: WatchedSource[] = [
  { connector: 'whatsapp', sourceKey: 'whatsapp:grade3', sourceLabel: '3rd grade' },
  { connector: 'classdojo', sourceKey: 'classdojo:ella', sourceLabel: 'Ella class' },
]
const at = (iso: string) => new Date(iso)

function marks() {
  const m = new Map<string, Date>()
  return { get: (k: string) => m.get(k) ?? null, set: vi.fn(async (k: string, d: Date) => { m.set(k, d) }), m }
}
function client(error: unknown = null) {
  const upserts: [unknown[], unknown][] = []
  return { upserts, from: (t: string) => ({ upsert: async (rows: unknown[], opts: unknown) => { expect(t).toBe('school_feed_messages'); upserts.push([rows, opts]); return { error } } }) }
}
function filled() {
  const b = new MessageBuffer()
  b.add('whatsapp:grade3', { id: 'wa-1', timestamp: at('2026-12-02T14:00:00Z'), sender: 'Ms. A', text: 'Spelling test Friday' })
  b.add('whatsapp:grade3', { id: 'wa-2', timestamp: at('2026-12-02T15:00:00Z'), sender: 'Ms. A', text: 'Pajama day' })
  b.add('classdojo:ella', { timestamp: at('2026-12-02T16:00:00Z'), sender: 'Mr. B', text: 'Reading log' })
  return b
}

describe('messageKey', () => {
  it('uses the source id when there is one, else a stable content hash', () => {
    expect(messageKey({ id: 'wa-1', timestamp: at('2026-12-02T14:00:00Z'), sender: 'A', text: 'x' })).toBe('id:wa-1')
    const m = { timestamp: at('2026-12-02T14:00:00Z'), sender: 'A', text: 'x' }
    const hash = createHash('sha256').update(`at:${m.timestamp.getTime()}|A|x`).digest('hex')
    expect(messageKey(m)).toBe(`hash:${hash}`)
    expect(messageKey({ ...m })).toBe(messageKey(m))
  })
})

describe('storeMessages', () => {
  it("upserts every source's messages with ignoreDuplicates", async () => {
    const c = client()
    const r = await storeMessages({ buffer: filled(), sources, config, highWater: marks(), householdId: 'h-1', client: c })
    expect(r).toEqual({ stored: 3, failed: false })
    const [rows, opts] = c.upserts[0]
    expect(opts).toEqual({ onConflict: 'source_key,message_key', ignoreDuplicates: true })
    expect(rows).toContainEqual({
      household_id: 'h-1', user_id: 'u-1', connector: 'whatsapp', source_key: 'whatsapp:grade3', source_label: '3rd grade',
      message_key: 'id:wa-1', sent_at: '2026-12-02T14:00:00.000Z', sender: 'Ms. A', text: 'Spelling test Friday',
    })
    expect(rows).toHaveLength(3)
  })

  it('ignores messages already stored: a second tick sends nothing new', async () => {
    const c = client()
    const b = filled()
    const seen = new Set<string>()
    const both = { ...config, digestMode: 'both' } as Config
    await storeMessages({ buffer: b, sources, config: both, highWater: marks(), householdId: 'h-1', client: c, seen })
    const r = await storeMessages({ buffer: b, sources, config: both, highWater: marks(), householdId: 'h-1', client: c, seen })
    expect(r).toEqual({ stored: 0, failed: false })
    expect(c.upserts).toHaveLength(1)
  })

  it('table mode drains and advances high-water only after a successful insert', async () => {
    const b = filled()
    const hw = marks()
    await storeMessages({ buffer: b, sources, config, highWater: hw, householdId: 'h-1', client: client() })
    expect(b.peek('whatsapp:grade3')).toEqual([])
    expect(b.peek('classdojo:ella')).toEqual([])
    expect(hw.m.get('whatsapp:grade3')).toEqual(at('2026-12-02T15:00:00Z'))
    expect(hw.m.get('classdojo:ella')).toEqual(at('2026-12-02T16:00:00Z'))
  })

  it('both mode leaves the buffer and the marks for the email', async () => {
    const b = filled()
    const hw = marks()
    await storeMessages({ buffer: b, sources, config: { ...config, digestMode: 'both' } as Config, highWater: hw, householdId: 'h-1', client: client() })
    expect(b.peek('whatsapp:grade3')).toHaveLength(2)
    expect(hw.set).not.toHaveBeenCalled()
  })

  it('an insert error keeps the buffer and the marks', async () => {
    const b = filled()
    const hw = marks()
    const seen = new Set<string>()
    const r = await storeMessages({ buffer: b, sources, config, highWater: hw, householdId: 'h-1', client: client({ message: 'boom' }), seen })
    expect(r).toEqual({ stored: 0, failed: true })
    expect(b.peek('whatsapp:grade3')).toHaveLength(2)
    expect(hw.set).not.toHaveBeenCalled()
    expect(seen.size).toBe(0)
  })

  it('a source no longer watched is not stored', async () => {
    const c = client()
    const b = filled()
    b.add('whatsapp:dropped', { id: 'x', timestamp: at('2026-12-02T14:00:00Z'), sender: 'A', text: 'x' })
    const r = await storeMessages({ buffer: b, sources, config, highWater: marks(), householdId: 'h-1', client: c })
    expect(r.stored).toBe(3)
  })
})
