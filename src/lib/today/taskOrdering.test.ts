import { describe, it, expect } from 'vitest'
import { SORT_ORDER_GAP, reorderTasksByDrag, reorderTasksToIndex } from '@/lib/today/taskOrdering'

describe('reorderTasksByDrag', () => {
  const orders = (pairs: [string, number | null][]) => new Map(pairs)

  it('writes ONE row when there is room between neighbours', () => {
    // a=0, b=1000, c=2000 — move c between a and b
    const writes = reorderTasksByDrag(['a','b','c'], 'c', 'b',
      orders([['a',0],['b',1000],['c',2000]]))
    expect(writes).toHaveLength(1)
    expect(writes[0].id).toBe('c')
    expect(writes[0].sortOrder).toBeGreaterThan(0)
    expect(writes[0].sortOrder).toBeLessThan(1000)
  })

  it('writes one row when dropped at the very end', () => {
    const writes = reorderTasksByDrag(['a','b','c'], 'a', 'c',
      orders([['a',0],['b',1000],['c',2000]]))
    expect(writes).toHaveLength(1)
    expect(writes[0].id).toBe('a')
    expect(writes[0].sortOrder).toBeGreaterThan(2000)
  })

  it('writes one row when moved to the very front', () => {
    const writes = reorderTasksByDrag(['a','b','c'], 'b', 'a',
      orders([['a',0],['b',1000],['c',2000]]))
    expect(writes).toHaveLength(1)
    expect(writes[0].id).toBe('b')
    expect(writes[0].sortOrder).toBeLessThan(0)
    // negative is correct — sort_order is a plain nullable integer with no non-negative constraint
    expect(writes[0].sortOrder).toBe(-1000)
  })

  it('renormalises the whole list when the gap collapses', () => {
    // a=0, b=1 — no integer strictly between them
    const writes = reorderTasksByDrag(['a','b','c'], 'c', 'b',
      orders([['a',0],['b',1],['c',5000]]))
    expect(writes.length).toBeGreaterThan(1)
    const byId = new Map(writes.map(w => [w.id, w.sortOrder]))
    // after renormalise the requested order must actually hold
    expect(byId.get('a')!).toBeLessThan(byId.get('c')!)
    expect(byId.get('c')!).toBeLessThan(byId.get('b')!)
    // and the gaps are restored
    expect(new Set(writes.map(w => w.sortOrder)).size).toBe(writes.length)
  })

  it('renormalises when any participant has a null order', () => {
    const writes = reorderTasksByDrag(['a','b'], 'b', 'a', orders([['a',null],['b',null]]))
    expect(writes).toHaveLength(2)
    expect(writes[0].sortOrder).toBe(0)
    expect(writes[1].sortOrder).toBe(SORT_ORDER_GAP)
  })

  it('returns no writes when the item is dropped on itself', () => {
    expect(reorderTasksByDrag(['a','b'], 'a', 'a', orders([['a',0],['b',1000]]))).toEqual([])
  })

  it('returns no writes for an unknown id', () => {
    expect(reorderTasksByDrag(['a','b'], 'zz', 'a', orders([['a',0],['b',1000]]))).toEqual([])
  })
})

describe('reorderTasksToIndex', () => {
  const orders = (pairs: [string, number | null][]) => new Map(pairs)

  it('writes ONE row when there is room at the target index', () => {
    // a=0, b=1000, c=2000 — move c into the gap at index 1 (between a and b)
    const writes = reorderTasksToIndex(['a', 'b', 'c'], 'c', 1,
      orders([['a', 0], ['b', 1000], ['c', 2000]]))
    expect(writes).toHaveLength(1)
    expect(writes[0].id).toBe('c')
    expect(writes[0].sortOrder).toBeGreaterThan(0)
    expect(writes[0].sortOrder).toBeLessThan(1000)
  })

  it('writes one row when moved to the front', () => {
    const writes = reorderTasksToIndex(['a', 'b', 'c'], 'c', 0,
      orders([['a', 0], ['b', 1000], ['c', 2000]]))
    expect(writes).toHaveLength(1)
    expect(writes[0].id).toBe('c')
    expect(writes[0].sortOrder).toBeLessThan(0)
  })

  it('writes one row when moved past the end', () => {
    const writes = reorderTasksToIndex(['a', 'b', 'c'], 'a', 3,
      orders([['a', 0], ['b', 1000], ['c', 2000]]))
    expect(writes).toHaveLength(1)
    expect(writes[0].id).toBe('a')
    expect(writes[0].sortOrder).toBeGreaterThan(2000)
  })

  it('renormalises when the gap at the target is spent', () => {
    const writes = reorderTasksToIndex(['a', 'b', 'c'], 'c', 1,
      orders([['a', 0], ['b', 1], ['c', 5000]]))
    expect(writes.length).toBeGreaterThan(1)
    const byId = new Map(writes.map((w) => [w.id, w.sortOrder]))
    expect(byId.get('a')!).toBeLessThan(byId.get('c')!)
    expect(byId.get('c')!).toBeLessThan(byId.get('b')!)
  })

  it('returns no writes when the index is where the item already sits', () => {
    // Dropping into the gap immediately before yourself is a no-op...
    expect(reorderTasksToIndex(['a', 'b'], 'a', 0, orders([['a', 0], ['b', 1000]]))).toEqual([])
    // ...and so is the gap immediately after.
    expect(reorderTasksToIndex(['a', 'b'], 'a', 1, orders([['a', 0], ['b', 1000]]))).toEqual([])
  })

  it('clamps an out-of-range index rather than producing nonsense', () => {
    const writes = reorderTasksToIndex(['a', 'b', 'c'], 'a', 99,
      orders([['a', 0], ['b', 1000], ['c', 2000]]))
    expect(writes).toHaveLength(1)
    expect(writes[0].sortOrder).toBeGreaterThan(2000)
  })

  it('returns no writes for an unknown id', () => {
    expect(reorderTasksToIndex(['a', 'b'], 'zz', 0, orders([['a', 0], ['b', 1000]]))).toEqual([])
  })
})
