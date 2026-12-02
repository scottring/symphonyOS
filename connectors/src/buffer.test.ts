import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MessageBuffer } from './buffer'

const msg = (iso: string, text: string) => ({ timestamp: new Date(iso), sender: 'A', text })

describe('MessageBuffer', () => {
  it('collects per source and drains only that source', () => {
    const b = new MessageBuffer()
    b.add('whatsapp:one', msg('2026-08-25T12:00:00Z', 'a'))
    b.add('whatsapp:two', msg('2026-08-25T12:01:00Z', 'b'))
    expect(b.drain('whatsapp:one').map((m) => m.text)).toEqual(['a'])
    expect(b.drain('whatsapp:two').map((m) => m.text)).toEqual(['b'])
  })

  it('empties on drain so a delivered batch is never sent twice', () => {
    const b = new MessageBuffer()
    b.add('s', msg('2026-08-25T12:00:00Z', 'a'))
    b.drain('s')
    expect(b.drain('s')).toEqual([])
  })

  it('restores a batch when delivery failed, ahead of anything that arrived since', () => {
    const b = new MessageBuffer()
    const failed = [msg('2026-08-25T12:00:00Z', 'older')]
    b.add('s', msg('2026-08-25T12:05:00Z', 'newer'))
    b.restore('s', failed)
    expect(b.drain('s').map((m) => m.text)).toEqual(['older', 'newer'])
  })

  it('lists only sources holding messages', () => {
    const b = new MessageBuffer()
    b.add('s', msg('2026-08-25T12:00:00Z', 'a'))
    expect(b.keys()).toEqual(['s'])
    b.drain('s')
    expect(b.keys()).toEqual([])
  })

  // 2026-11-11: WhatsApp keeps no history the worker can re-read, so a restart
  // used to lose the day's messages. The buffer now lives on the volume.
  it('survives a restart: a new buffer on the same file has what the old one held', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'buf-')), 'buffer.json')
    const a = new MessageBuffer(file)
    a.add('whatsapp:one', msg('2026-11-11T12:00:00Z', 'kept'))
    a.add('whatsapp:two', msg('2026-11-11T12:01:00Z', 'sent'))
    a.drain('whatsapp:two')
    const b = new MessageBuffer(file)
    b.load()
    expect(b.keys()).toEqual(['whatsapp:one'])
    const [m] = b.drain('whatsapp:one')
    expect(m!.text).toBe('kept')
    expect(m!.timestamp).toBeInstanceOf(Date)
  })

  it('a missing file is an empty buffer', () => {
    const b = new MessageBuffer(join(tmpdir(), 'no-such-dir-xyz', 'buffer.json'))
    b.load()
    expect(b.keys()).toEqual([])
  })

  it('keeps a message with an id once', () => {
    const b = new MessageBuffer()
    expect(b.add('s', { ...msg('2026-11-11T12:00:00Z', 'a'), id: 'X' })).toBe(true)
    expect(b.add('s', { ...msg('2026-11-11T12:00:00Z', 'a'), id: 'X' })).toBe(false)
    expect(b.drain('s')).toHaveLength(1)
  })

  // 2026-12-02: ClassDojo posts carried no id, and every 5-minute retry after
  // a failed send re-pulled the same posts. Two weeks of retries turned ~30
  // posts into 2,100 copies, and the bloated digest prompt then ran through
  // the AI allowance. A message without an id is kept once by its content.
  it('keeps a message without an id once, by when, who and what', () => {
    const b = new MessageBuffer()
    expect(b.add('s', msg('2026-11-11T12:00:00Z', 'a'))).toBe(true)
    expect(b.add('s', msg('2026-11-11T12:00:00Z', 'a'))).toBe(false)
    expect(b.add('s', msg('2026-11-11T12:00:00Z', 'b'))).toBe(true)
    expect(b.drain('s')).toHaveLength(2)
  })

  it('a restored batch does not double what was re-added meanwhile', () => {
    const b = new MessageBuffer()
    b.add('s', msg('2026-11-11T12:00:00Z', 'a'))
    const failed = b.drain('s')
    b.add('s', msg('2026-11-11T12:00:00Z', 'a'))
    b.add('s', msg('2026-11-11T12:05:00Z', 'new'))
    b.restore('s', failed)
    expect(b.drain('s').map((m) => m.text)).toEqual(['a', 'new'])
  })

  it('loading a file that already holds copies keeps one of each', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'buf-')), 'buffer.json')
    const copy = { timestamp: '2026-11-17T20:26:20.255Z', sender: 'Ms. B', text: 'Field trip Friday' }
    writeFileSync(file, JSON.stringify({ 'classdojo:x': [copy, copy, copy, { ...copy, text: 'Other' }] }))
    const b = new MessageBuffer(file)
    b.load()
    expect(b.drain('classdojo:x').map((m) => m.text)).toEqual(['Field trip Friday', 'Other'])
  })

  it('a re-pulled post that now has an id matches its id-less copy', () => {
    const b = new MessageBuffer()
    b.add('s', msg('2026-11-17T20:26:20.255Z', 'Field trip Friday'))
    expect(b.add('s', { ...msg('2026-11-17T20:26:20.255Z', 'Field trip Friday'), id: 'p1' })).toBe(false)
    expect(b.drain('s')).toHaveLength(1)
  })
})

describe('MessageBuffer peek and discard (storing to Symphony)', () => {
  it('peek returns a copy and leaves the buffer alone', () => {
    const b = new MessageBuffer()
    b.add('s', msg('2026-12-02T12:00:00Z', 'a'))
    const seen = b.peek('s')
    seen.pop()
    expect(b.peek('s').map((m) => m.text)).toEqual(['a'])
  })

  it('discard removes only the stored messages, keeping one that arrived meanwhile', () => {
    const b = new MessageBuffer()
    b.add('s', msg('2026-12-02T12:00:00Z', 'a'))
    const stored = b.peek('s')
    b.add('s', msg('2026-12-02T12:05:00Z', 'b'))
    b.discard('s', stored)
    expect(b.peek('s').map((m) => m.text)).toEqual(['b'])
  })
})
