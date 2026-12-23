import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TimelineItem } from '@/types/timeline'
import { useGuestHiding } from './useGuestHiding'

const at = (h: number, d = 23) => new Date(2026, 11, d, h)
const party = [{ id: 'e', type: 'event', title: 'Sleepover', startTime: at(18), endTime: at(20), completed: false }] as TimelineItem[]
const none: TimelineItem[] = []

describe('hiding for guests', () => {
  beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); vi.setSystemTime(at(20)) })
  afterEach(() => vi.useRealTimers())

  it('a tap holds through a reload, until 9 the next morning', () => {
    const { result, unmount } = renderHook(() => useGuestHiding('k', none, at(20)))
    expect(result.current.guests).toBe(false)
    act(() => result.current.choose(true))
    expect(result.current.guests).toBe(true)
    unmount()
    expect(renderHook(() => useGuestHiding('k', none, at(8, 24))).result.current.guests).toBe(true)
    expect(renderHook(() => useGuestHiding('k', none, at(9, 24))).result.current.guests).toBe(false)
  })
  it('remembers a sleepover after midnight, and a hold overrules the calendar', () => {
    const { result, rerender } = renderHook(({ items, now }) => useGuestHiding('k', items, now), { initialProps: { items: party, now: at(20) } })
    expect(result.current.guests).toBe(true)
    rerender({ items: none, now: at(6, 24) })
    expect(result.current.guests).toBe(true)
    act(() => result.current.choose(false))
    expect(result.current.guests).toBe(false)
  })
})
