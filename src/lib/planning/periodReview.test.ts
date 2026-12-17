import { describe, it, expect } from 'vitest'
import { createMockTask } from '@/test/mocks/factories'
import { dayNote, movedOn, reviewTarget, weekPhrase, taskReviewState, weekReviewState } from './periodReview'

const OCT = new Date(2026, 9, 1)
const onOctober = (status: 'open' | 'done' | 'carried' | 'removed', completed = false) =>
  createMockTask({ completed, commitments: [{ level: 'month', periodStart: OCT, status }] })

describe('taskReviewState', () => {
  it('reads each line from its commitment to the period', () => {
    expect(taskReviewState(onOctober('open'), 'month', OCT, { isCurrent: false })).toBe('open')
    expect(taskReviewState(onOctober('done'), 'month', OCT, { isCurrent: false })).toBe('done')
    expect(taskReviewState(onOctober('open', true), 'month', OCT, { isCurrent: false })).toBe('done')
    expect(taskReviewState(onOctober('carried'), 'month', OCT, { isCurrent: false })).toBe('moved')
  })

  it('a line removed from the period is no longer on its list', () => {
    expect(taskReviewState(onOctober('removed'), 'month', OCT, { isCurrent: false })).toBeUndefined()
    expect(taskReviewState(onOctober('open'), 'month', new Date(2026, 10, 1), { isCurrent: false })).toBeUndefined()
  })
})

describe('weekPhrase and dayNote', () => {
  it('names a week by its dates and a line by its day', () => {
    const today = new Date(2026, 9, 20)
    expect(weekPhrase(new Date(2026, 9, 17), today)).toBe('this week')
    expect(weekPhrase(new Date(2026, 9, 10), today)).toBe('the week of Oct 10')
    expect(dayNote(undefined)).toBe('No day yet')
    expect(dayNote(new Date(2026, 9, 17))).toBe('Sat, Oct 17')
    expect(dayNote(new Date(2026, 9, 17, 10, 30), true)).toBe('Sat, Oct 17 · 10:30 AM')
  })
})

describe('movedOn', () => {
  it('names where a carried line went; an open, done or completed line has not moved on', () => {
    const nov = new Date(2026, 10, 1)
    const carried = createMockTask({ commitments: [{ level: 'month', periodStart: OCT, status: 'carried', carriedTo: nov }] })
    expect(movedOn(carried, 'month', OCT, { isCurrent: true })).toEqual({ to: nov })
    expect(movedOn(onOctober('open'), 'month', OCT, { isCurrent: true })).toBeNull()
    expect(movedOn(onOctober('done'), 'month', OCT, { isCurrent: true })).toBeNull()
    expect(movedOn({ ...carried, completed: true }, 'month', OCT, { isCurrent: true })).toBeNull()
  })
})

describe('weekReviewState', () => {
  const WEEK = new Date(2026, 9, 17)
  it('a task with a day in the week is on it, with or without a week commitment', () => {
    expect(weekReviewState(createMockTask({ scheduledFor: new Date(2026, 9, 20, 9) }), WEEK, { isCurrent: true })).toBe('open')
    expect(weekReviewState(createMockTask({ scheduledFor: new Date(2026, 9, 23), completed: true }), WEEK, { isCurrent: true })).toBe('done')
    expect(weekReviewState(createMockTask({ scheduledFor: new Date(2026, 9, 24) }), WEEK, { isCurrent: true })).toBeUndefined()
    expect(weekReviewState(createMockTask({ commitments: [{ level: 'week', periodStart: WEEK, status: 'carried' }] }), WEEK, { isCurrent: true })).toBe('moved')
  })
})

describe('reviewTarget (2026-10-17)', () => {
  const week = { start: new Date(2026, 9, 17), end: new Date(2026, 9, 24) }
  it('a week under way offers the week before; its last day and after, its own; a coming one, none', () => {
    expect(reviewTarget(week, new Date(2026, 9, 17, 9), 1)).toBe('previous')
    expect(reviewTarget(week, new Date(2026, 9, 22, 23), 1)).toBe('previous')
    expect(reviewTarget(week, new Date(2026, 9, 23, 8), 1)).toBe('this')
    expect(reviewTarget(week, new Date(2026, 9, 30), 1)).toBe('this')
    expect(reviewTarget(week, new Date(2026, 9, 16), 1)).toBe('none')
  })
  it('a month opens its own review three days before it ends', () => {
    const oct = { start: new Date(2026, 9, 1), end: new Date(2026, 10, 1) }
    expect(reviewTarget(oct, new Date(2026, 9, 28, 23), 3)).toBe('previous')
    expect(reviewTarget(oct, new Date(2026, 9, 29), 3)).toBe('this')
  })
})
