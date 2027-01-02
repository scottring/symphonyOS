import { describe, expect, it } from 'vitest'
import { hiddenOf, isHidden } from './timelineHidden'

describe('timelineHidden', () => {
  it('hides a routine every time, all its doses and its steps list, and anything else that day only', () => {
    const all = [hiddenOf({ id: 'routine-r1#2' }, '2027-01-05'), hiddenOf({ id: 'task-t1' }, '2027-01-05')]
    expect(isHidden({ id: 'routine-r1' }, '2027-02-01', all)).toBe(true)
    expect(isHidden({ id: 'routine-collection-r1' }, '2027-02-01', all)).toBe(true)
    expect(isHidden({ id: 'task-t1' }, '2027-01-05', all)).toBe(true)
    expect(isHidden({ id: 'task-t1' }, '2027-01-06', all)).toBe(false)
    expect(isHidden({ id: 'event-t1' }, '2027-01-05', all)).toBe(false)
  })
})
