import { describe, expect, it } from 'vitest'
import { repeatedRoutineHides, boardIdentity, loadBoardMemory, rememberVisibility, visibilityFor } from './boardVisibility'

describe('kitchen display memory', () => {
  const id = boardIdentity('home', ['routine-1'], ['one', 'two'])!
  const day = '2026-12-21'
  it('requires a stable source and the same owners, independent of their order', () => {
    expect(boardIdentity('home', [], [])).toBeNull()
    expect(boardIdentity('home', ['routine-1'], ['two', 'one'])).toBe(id)
    expect(boardIdentity('home', ['routine-1'], ['two'])).not.toBe(id)
    expect(boardIdentity('home', ['routine-2'], ['one', 'two'])).not.toBe(id)
    expect(boardIdentity('school', ['routine-1'], ['one', 'two'])).not.toBe(id)
  })
  it('can suggest after two distinct days, never silently makes a hide permanent', () => {
    const first = rememberVisibility({}, id, 'today', day)
    const same = rememberVisibility(first, id, 'today', day)
    expect(visibilityFor(same, id, day)).toBe('today')
    expect(visibilityFor(same, id, '2026-12-22')).toBe('visible')
    const second = rememberVisibility(same, id, 'today', '2026-12-22')
    expect(visibilityFor(second, id, '2026-12-22')).toBe('suggest')
    expect(visibilityFor(second, id, '2026-12-23')).toBe('visible')
    const keep = rememberVisibility(second, id, 'keep', '2026-12-22')
    expect(visibilityFor(keep, id, '2026-12-23')).toBe('kept')
    expect(rememberVisibility(keep, id, 'restore', day)).toEqual({})
  })
  it('forgets stale hides without expiring confirmed preferences', () => {
    const first = rememberVisibility({}, id, 'today', day)
    const later = '2027-01-22'
    const saved = rememberVisibility(first, 'another', 'keep', day)
    const next = rememberVisibility(saved, id, 'today', later)
    expect(visibilityFor(next, id, later)).toBe('today')
    expect(visibilityFor(next, 'another', later)).toBe('kept')
  })
  it('fails open for damaged preferences', () => {
    localStorage.setItem('bad-memory', '{')
    expect(loadBoardMemory('bad-memory')).toEqual({})
    localStorage.setItem('bad-memory', JSON.stringify({ [id]: { keep: 'true' } }))
    expect(loadBoardMemory('bad-memory')).toEqual({})
    localStorage.removeItem('bad-memory')
  })
})

it('describes patterns across current routines without creating a preference', () => {
  const a = rememberVisibility({}, 'one', 'today', '2026-12-21')
  const b = rememberVisibility(a, 'two', 'today', '2026-12-21')
  expect(repeatedRoutineHides(b, ['one','two'], '2026-12-21')).toBe(0)
  const c = rememberVisibility(b, 'two', 'today', '2026-12-22')
  expect(repeatedRoutineHides(c, ['one','two','one'], '2026-12-22')).toBe(2)
  expect(repeatedRoutineHides(c, ['two',null], '2026-12-22')).toBe(0)
  expect(repeatedRoutineHides(c, ['one','two'], '2027-01-31')).toBe(0)
  expect(visibilityFor(c, 'one', '2026-12-22')).toBe('visible')
  expect(repeatedRoutineHides(rememberVisibility(c, 'two', 'restore', '2026-12-22'), ['one','two'], '2026-12-22')).toBe(0)
})
