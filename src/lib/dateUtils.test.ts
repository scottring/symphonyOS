import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  toDateString, parseLocalDate, getTodayString, isToday, isSameDay, startOfDay, endOfDay,
  addDays, isWeekend,
} from './dateUtils'

describe('dateUtils', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // Set to Saturday, June 15, 2024 at noon
    vi.setSystemTime(new Date('2024-06-15T12:00:00'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('toDateString', () => {
    it('formats date as YYYY-MM-DD', () => {
      const date = new Date(2024, 5, 15) // June 15, 2024
      expect(toDateString(date)).toBe('2024-06-15')
    })

    it('pads single digit months', () => {
      const date = new Date(2024, 0, 15) // January 15, 2024
      expect(toDateString(date)).toBe('2024-01-15')
    })

    it('pads single digit days', () => {
      const date = new Date(2024, 5, 5) // June 5, 2024
      expect(toDateString(date)).toBe('2024-06-05')
    })
  })

  describe('parseLocalDate', () => {
    it('parses YYYY-MM-DD string to Date', () => {
      const date = parseLocalDate('2024-06-15')
      expect(date.getFullYear()).toBe(2024)
      expect(date.getMonth()).toBe(5) // 0-indexed
      expect(date.getDate()).toBe(15)
    })

    it('handles first day of month', () => {
      const date = parseLocalDate('2024-01-01')
      expect(date.getMonth()).toBe(0)
      expect(date.getDate()).toBe(1)
    })
  })

  describe('getTodayString', () => {
    it('returns current date as string', () => {
      expect(getTodayString()).toBe('2024-06-15')
    })
  })

  describe('isToday', () => {
    it('returns true for today', () => {
      expect(isToday('2024-06-15')).toBe(true)
    })

    it('returns false for other dates', () => {
      expect(isToday('2024-06-14')).toBe(false)
      expect(isToday('2024-06-16')).toBe(false)
    })
  })

  describe('isSameDay', () => {
    it('returns true for same day', () => {
      const date1 = new Date(2024, 5, 15, 10, 0, 0)
      const date2 = new Date(2024, 5, 15, 22, 30, 45)
      expect(isSameDay(date1, date2)).toBe(true)
    })

    it('returns false for different days', () => {
      const date1 = new Date(2024, 5, 15)
      const date2 = new Date(2024, 5, 16)
      expect(isSameDay(date1, date2)).toBe(false)
    })
  })

  describe('startOfDay', () => {
    it('returns midnight of the given date', () => {
      const date = new Date(2024, 5, 15, 14, 30, 45, 500)
      const start = startOfDay(date)

      expect(start.getHours()).toBe(0)
      expect(start.getMinutes()).toBe(0)
      expect(start.getSeconds()).toBe(0)
      expect(start.getMilliseconds()).toBe(0)
    })

    it('does not mutate original date', () => {
      const date = new Date(2024, 5, 15, 14, 30)
      startOfDay(date)
      expect(date.getHours()).toBe(14)
    })
  })

  describe('endOfDay', () => {
    it('returns 23:59:59.999 of the given date', () => {
      const date = new Date(2024, 5, 15, 10, 0, 0)
      const end = endOfDay(date)

      expect(end.getHours()).toBe(23)
      expect(end.getMinutes()).toBe(59)
      expect(end.getSeconds()).toBe(59)
      expect(end.getMilliseconds()).toBe(999)
    })

    it('does not mutate original date', () => {
      const date = new Date(2024, 5, 15, 10, 0)
      endOfDay(date)
      expect(date.getHours()).toBe(10)
    })
  })

  describe('addDays', () => {
    it('adds days to date', () => {
      const date = new Date(2024, 5, 15)
      const result = addDays(date, 5)
      expect(result.getDate()).toBe(20)
    })

    it('handles month overflow', () => {
      const date = new Date(2024, 5, 28) // June 28
      const result = addDays(date, 5)
      expect(result.getMonth()).toBe(6) // July
      expect(result.getDate()).toBe(3)
    })

    it('does not mutate original date', () => {
      const date = new Date(2024, 5, 15)
      addDays(date, 5)
      expect(date.getDate()).toBe(15)
    })
  })

  describe('isWeekend', () => {
    it('returns true for Saturday', () => {
      const saturday = new Date(2024, 5, 15)
      expect(isWeekend(saturday)).toBe(true)
    })

    it('returns true for Sunday', () => {
      const sunday = new Date(2024, 5, 16)
      expect(isWeekend(sunday)).toBe(true)
    })

    it('returns false for weekdays', () => {
      const monday = new Date(2024, 5, 17)
      const friday = new Date(2024, 5, 21)
      expect(isWeekend(monday)).toBe(false)
      expect(isWeekend(friday)).toBe(false)
    })
  })

})
