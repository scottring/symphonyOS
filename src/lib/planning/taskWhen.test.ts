import { describe, it, expect } from 'vitest'
import { taskWhenParts } from './taskWhen'

const WED = new Date(2026, 8, 23, 9, 0) // Wed 23 Sep 2026

describe('taskWhenLabel', () => {

  it('keeps the week commitment beside the day it was given (S1-14)', () => {
    // The walk confirmed the data survives; the pane has to show it, or
    // choosing a day looks like it consumed the week. A COMMITMENT record is
    // what proves the week was chosen.
    const parts = taskWhenParts({
      scheduledFor: new Date(2026, 8, 25), isAllDay: true, weekStart: new Date(2026, 8, 20),
      commitments: [{ level: 'week', periodStart: new Date(2026, 8, 20), status: 'open' }],
    }, WED)
    expect(parts).toEqual(['Fri, Sep 25 · all day', 'Week of Sep 20'])
  })

  // deriveCache gives a dated task the week of its day. Announcing that as a
  // week is claiming a commitment nobody made.
  it('does not announce a week the date merely falls inside', () => {
    expect(taskWhenParts({
      scheduledFor: new Date(2026, 8, 25), isAllDay: true, weekStart: new Date(2026, 8, 20),
      monthStart: new Date(2026, 8, 1),
      commitments: [{ level: 'month', periodStart: new Date(2026, 8, 1), status: 'open' }],
    }, WED)).toEqual(['Fri, Sep 25 · all day'])
  })

  // A row from before commitments has only its cache; it must not lose its
  // week to the new rule.
  it('still reads a legacy row\'s cached week when it has no records at all', () => {
    expect(taskWhenParts({ weekStart: new Date(2026, 8, 20) }, WED)).toEqual(['Week of Sep 20'])
  })

  // Same contract as committedTo: only a NON-empty array counts as records,
  // so an empty one falls through to the cache like any pre-commitments row.
  it('treats an empty commitments array as a legacy row, as committedTo does', () => {
    expect(taskWhenParts({ weekStart: new Date(2026, 8, 20), commitments: [] }, WED)).toEqual(['Week of Sep 20'])
  })

  it('does not resurrect a week whose commitment was removed', () => {
    expect(taskWhenParts({
      weekStart: new Date(2026, 8, 20),
      commitments: [{ level: 'week', periodStart: new Date(2026, 8, 20), status: 'removed' }],
    }, WED)).toEqual([])
  })

})
