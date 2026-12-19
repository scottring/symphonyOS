import { describe, expect, it } from 'vitest'
import { mergeRun, scopeFor, shareKey, toRows, validate, type Incoming, type Row } from './suggestions'

const src = { id: 't1', table: 'tasks' as const, label: 'Book flights' }
const idea = (key: string, over: Record<string, unknown> = {}) => ({
  key, part: 'eat', kind: 'idea', title: 'Pizza place', why: 'Liam likes pizza', sources: [src], ...over,
})

describe('validate', () => {
  it('keeps 3 ideas per part and drops the 4th', () => {
    const r = validate([idea('a'), idea('b'), idea('c'), idea('d'), idea('e', { part: 'stay' })])
    expect(r.items.map((i) => i.key)).toEqual(['a', 'b', 'c', 'e'])
    expect(r.dropped).toHaveLength(1)
    expect(r.dropped[0]).toContain('d')
  })
  it('drops ideas without why or sources, and unknown part or kind', () => {
    const r = validate([
      idea('nowhy', { why: '' }),
      idea('nosrc', { sources: [] }),
      idea('badpart', { part: 'moon' }),
      idea('badkind', { kind: 'poem' }),
      idea('ok'),
    ])
    expect(r.items.map((i) => i.key)).toEqual(['ok'])
    expect(r.dropped).toHaveLength(4)
    for (const k of ['nowhy', 'nosrc', 'badpart', 'badkind']) expect(r.dropped.some((d) => d.includes(k))).toBe(true)
  })
  it('refuses a key ending in :private, which is reserved for the private half of a checklist', () => {
    const r = validate([idea('eat:a:private'), idea('eat:b')])
    expect(r.items.map((i) => i.key)).toEqual(['eat:b'])
    expect(r.dropped[0]).toContain('eat:a:private')
  })
  it('keeps the first of a duplicated key and names the rest as dropped', () => {
    const r = validate([idea('a', { title: 'First' }), idea('a', { title: 'Second' }), idea('b')])
    expect(r.items.map((i) => i.title)).toEqual(['First', 'Pizza place'])
    expect(r.dropped).toHaveLength(1)
    expect(r.dropped[0]).toContain('duplicate')
  })
  it('needs a title for needs_you and items in a checklist; those do not count toward the cap', () => {
    const r = validate([
      { key: 'n1', part: 'before', kind: 'needs_you', title: '', sources: [] },
      { key: 'n2', part: 'before', kind: 'needs_you', title: 'Passports', sources: [] },
      { key: 'c1', part: 'packing', kind: 'checklist', title: 'Pack', sources: [], groups: [{ name: 'Kids', items: [] }] },
      { key: 'c2', part: 'packing', kind: 'checklist', title: 'Pack', sources: [], groups: [{ name: 'Kids', items: [{ text: 'Socks' }] }] },
      idea('a'), idea('b'), idea('c'),
    ])
    expect(r.items.map((i) => i.key)).toEqual(['n2', 'c2', 'a', 'b', 'c'])
    expect(r.dropped).toHaveLength(2)
  })
})

describe('scopeFor', () => {
  const base = idea('a') as unknown as Incoming
  it('individual source gives individual', () => {
    expect(scopeFor({ ...base, sources: [{ ...src, scope: 'individual' }] }, 'compound')).toBe('individual')
  })
  it('private flag gives individual', () => {
    expect(scopeFor({ ...base, private: true }, 'compound')).toBe('individual')
  })
  it('otherwise takes the trip scope', () => {
    expect(scopeFor({ ...base, sources: [{ ...src, scope: 'couple' }] }, 'compound')).toBe('compound')
    expect(scopeFor(base, 'couple')).toBe('couple')
  })
})

describe('toRows', () => {
  const pack: Incoming = {
    key: 'pack', part: 'packing', kind: 'checklist', title: 'Packing', sources: [],
    groups: [
      { name: 'Kids', items: [{ text: 'Socks' }] },
      { name: 'Just you', private: true, items: [{ text: 'Pills' }] },
    ],
  }
  it('splits private groups into their own row', () => {
    const rows = toRows([pack], 'compound')
    expect(rows).toHaveLength(2)
    const shared = rows.find((r) => r.key === 'pack')!
    const priv = rows.find((r) => r.key === 'pack:private')!
    expect(shared.scope).toBe('compound')
    expect(priv.scope).toBe('individual')
    expect(shared.payload.groups!.map((g) => g.name)).toEqual(['Kids'])
    expect(priv.payload.groups!.map((g) => g.name)).toEqual(['Just you'])
  })
  it('yields only the private row when all groups are private', () => {
    const rows = toRows([{ ...pack, groups: [pack.groups![1]] }], 'compound')
    expect(rows.map((r) => r.key)).toEqual(['pack:private'])
  })
})

const ME = 'user-me'
const OTHER = 'user-other'

describe('mergeRun', () => {
  const row = (key: string, scope: Row['scope'] = 'compound'): Row => ({ key, part: 'eat', kind: 'idea', scope, payload: { title: key, sources: [] } })
  it('never upserts kept, dropped or done rows; upserts open and new', () => {
    const existing = [
      { key: 'k', scope: 'compound', status: 'kept' },
      { key: 'd', scope: 'compound', status: 'dropped' },
      { key: 'x', scope: 'compound', status: 'done' },
      { key: 'o', scope: 'compound', status: 'open' },
    ]
    const { upsert } = mergeRun(existing, [row('k'), row('d'), row('x'), row('o'), row('new')], ME)
    expect(upsert.map((r) => r.key)).toEqual(['o', 'new'])
  })
  it('removes open rows absent from incoming, matching on key and sharing', () => {
    const existing = [
      { key: 'gone', scope: 'compound', status: 'open' },
      { key: 'a', scope: 'individual', status: 'open' },
      { key: 'kept', scope: 'compound', status: 'kept' },
    ]
    const { removeKeys } = mergeRun(existing, [row('a', 'compound')], ME)
    expect(removeKeys).toEqual([{ key: 'gone', scope: 'compound', shareKey: 'household' }, { key: 'a', scope: 'individual', shareKey: ME }])
  })
  it('is idempotent', () => {
    const incoming = [row('a'), row('b')]
    const first = mergeRun([], incoming, ME)
    const existing = first.upsert.map((r) => ({ key: r.key, scope: r.scope, status: 'open' }))
    const second = mergeRun(existing, incoming, ME)
    expect(second.upsert).toEqual(first.upsert)
    expect(second.removeKeys).toEqual([])
  })
  it('treats couple and compound as one shared identity', () => {
    const { upsert, removeKeys } = mergeRun([{ key: 'a', scope: 'couple', status: 'kept' }], [row('a', 'compound')], ME)
    expect(upsert).toEqual([])
    expect(removeKeys).toEqual([])
  })
  it('keeps two members\' private rows with the same key apart', () => {
    const existing = [
      { key: 'pack:private', scope: 'individual', status: 'kept', user_id: OTHER },
      { key: 'leave:private', scope: 'individual', status: 'open', user_id: OTHER },
    ]
    const { upsert, removeKeys } = mergeRun(existing, [row('pack:private', 'individual')], ME)
    // The other member's kept row does not block mine, and their open row is never removed by my run.
    expect(upsert.map((r) => r.key)).toEqual(['pack:private'])
    expect(removeKeys).toEqual([])
    // And my own kept private row does block mine.
    expect(mergeRun([{ key: 'pack:private', scope: 'individual', status: 'kept', user_id: ME }], [row('pack:private', 'individual')], ME).upsert).toEqual([])
  })
  it('skips a new idea whose title matches a kept, dropped or done row under another key', () => {
    const existing = [
      { key: 'eat:pizza-place', scope: 'compound', status: 'dropped', payload: { title: 'Pizza by the River!' } },
      { key: 'todo:museum', scope: 'compound', status: 'kept', payload: { title: 'Museum' } },
      { key: 'todo:open', scope: 'compound', status: 'open', payload: { title: 'Skating' } },
    ]
    const incoming = [
      { ...row('eat:pizza'), payload: { title: 'pizza by the river', sources: [] } },
      { ...row('todo:the-museum'), payload: { title: 'Museum', sources: [] } },
      { ...row('todo:skate'), payload: { title: 'Skating', sources: [] } },
    ]
    const { upsert } = mergeRun(existing, incoming, ME)
    expect(upsert.map((r) => r.key)).toEqual(['todo:skate'])
  })
  it('does not apply the title check to checklists, whose halves share a title', () => {
    const existing = [{ key: 'pack', scope: 'compound', status: 'kept', kind: 'checklist', payload: { title: 'Pack' } }]
    const priv: Row = { key: 'pack:private', part: 'packing', kind: 'checklist', scope: 'individual', payload: { title: 'Pack', sources: [], groups: [{ name: 'Medicine', private: true, items: [{ text: 'Pills' }] }] } }
    expect(mergeRun(existing, [priv], ME).upsert.map((r) => r.key)).toEqual(['pack:private'])
  })
  it('shareKey matches the database column', () => {
    expect(shareKey('individual', ME)).toBe(ME)
    expect(shareKey('couple', ME)).toBe('household')
    expect(shareKey('compound', ME)).toBe('household')
  })
})
