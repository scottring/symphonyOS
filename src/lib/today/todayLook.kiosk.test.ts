import { afterEach, describe, expect, it, vi } from 'vitest'

// The real module: the suite-wide stand-in keeps older tests on the classic look.
vi.unmock('@/lib/today/todayLook')
const { isPicturePage, isPictureToday, readDayLook } = await vi.importActual<typeof import('./todayLook')>('./todayLook')

describe('Today is always the kiosk-style page', () => {
  afterEach(() => localStorage.clear())

  it('ignores an old classic choice on Today, and keeps it on Week and Later', () => {
    localStorage.setItem('symphony-today-look', 'classic')
    expect(readDayLook()).toBe('picture')
    expect(isPictureToday('/today')).toBe(true)
    expect(isPicturePage('/today')).toBe(true)
    expect(isPicturePage('/week')).toBe(false)
    expect(isPicturePage('/later')).toBe(false)
  })
})
