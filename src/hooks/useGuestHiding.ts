// src/hooks/useGuestHiding.ts
//
// Whether guests may be in the house, for a kid's tablet (Scott,
// 2026-12-23). The calendar says so by itself (guestsUntil); the kid's badge
// says so by hand: a tap hides the private steps at once, and holding it
// brings them back, also when the calendar guessed wrong. Either choice
// lasts until 9 the next morning and is kept on the tablet, so a reload with
// friends in the room doesn't undo it.

import { useCallback, useEffect, useState } from 'react'
import { guestsUntil, tomorrowMorning } from '@/lib/kids/kidPrivacy'
import type { TimelineItem } from '@/types/timeline'

interface Kept { choice?: { hide: boolean; until: number }; calendarUntil?: number }
const keyFor = (memberId: string) => `symphony.kid.guests.${memberId}`

function read(memberId: string): Kept {
  try { return (JSON.parse(localStorage.getItem(keyFor(memberId)) ?? '{}') ?? {}) as Kept } catch { return {} }
}

export function useGuestHiding(memberId: string, items: TimelineItem[], now: Date): { guests: boolean; choose: (hide: boolean) => void } {
  const [kept, setKept] = useState<Kept>(() => read(memberId))
  useEffect(() => {
    try { localStorage.setItem(keyFor(memberId), JSON.stringify(kept)) } catch { /* no storage: this visit only */ }
  }, [memberId, kept])

  // A sleepover leaves today's calendar at midnight: remember it.
  const calendar = guestsUntil(items, now)?.getTime() ?? 0
  useEffect(() => {
    if (calendar > 0) setKept((k) => (calendar > (k.calendarUntil ?? 0) ? { ...k, calendarUntil: calendar } : k))
  }, [calendar])

  const choose = useCallback((hide: boolean) => {
    setKept((k) => ({ ...k, choice: { hide, until: tomorrowMorning(new Date()).getTime() } }))
  }, [])

  const at = now.getTime()
  const byHand = kept.choice && at < kept.choice.until ? kept.choice.hide : null
  return { guests: byHand ?? at < Math.max(calendar, kept.calendarUntil ?? 0), choose }
}
