import { describe, expect, it } from 'vitest'
import { taskSourceLine } from './taskSource'

const now = new Date(2027, 0, 6, 12)
const line = (createdAt: Date, rest = {}) => taskSourceLine({ createdAt, ...rest } as Parameters<typeof taskSourceLine>[0], now)

describe('taskSourceLine — where a to-do came from, in one quiet line', () => {
  it('says the day it was added', () => {
    expect(line(new Date(2027, 0, 6, 9, 5))).toBe('Added today, 9:05 AM')
    expect(line(new Date(2027, 0, 5, 16))).toBe('Added yesterday, 4:00 PM')
    expect(line(new Date(2027, 0, 3, 9))).toBe('Added Sunday')
    expect(line(new Date(2026, 10, 2, 9))).toBe('Added November 2, 2026')
  })
  it('says when it was read off something, and nothing when the record has no date', () => {
    expect(line(new Date(2027, 0, 6, 9), { captureId: 'c1' })).toBe('From a page or message, today, 9:00 AM')
    expect(taskSourceLine({} as Parameters<typeof taskSourceLine>[0], now)).toBeNull()
  })
})
