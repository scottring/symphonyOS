// Private steps on a kid's tablet (Scott, 2026-12-23): anything about pee,
// pull-ups, the pee alarm or a dry night is out of sight during the day and
// whenever guests may be in the house. PURE: the clock comes in.
//
//   * By the clock: private steps show only from 7pm to 9am.
//   * By the calendar: an event today that sounds like company ("Playdate",
//     "Friends over", "Sitter") hides them from an hour before it to an hour
//     after; a sleepover, until 9 the next morning.
//   * By hand: see useGuestHiding.

import type { TimelineItem } from '@/types/timeline'
import type { KidRoutine, KidRoutineKind, KidRoutines, KidStep } from './kidPanelModel'

const PRIVATE_FROM = 19
const PRIVATE_TO = 9
const HOUR = 3_600_000

const PRIVATE = /\b(pee|pees|peed|peeing|potty|pull-?\s?ups?|bed\s?-?alarm|bed\s?-?wetting|dry\s?-?nights?|diapers?|accidents?|bed\s?pads?|padding|wet\s+(bed|sheets?|pajamas|pjs|clothes))\b/i

export function isPrivateStep(step: Pick<KidStep, 'title' | 'night'>): boolean {
  return !!step.night || PRIVATE.test(step.title)
}

/** Hours when a private step may be on the screen: bedtime to breakfast. */
export function isPrivateTime(now: Date): boolean {
  const h = now.getHours()
  return h >= PRIVATE_FROM || h < PRIVATE_TO
}

const SLEEPOVER = /\b(sleep\s?-?overs?|slumber party|house\s?-?guests?|staying (over|with us))\b/i
const COMPANY = /\b(play\s?-?dates?|guests?|visitors?|company|hosting|(baby)?-?sitters?|part(y|ies)|(coming|come|comes|friends?|cousins?|neighbou?rs?|family) (over|to visit|to stay)|over for (dinner|lunch|brunch|drinks|dessert))\b/i

/** 9 tomorrow morning. */
export function tomorrowMorning(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, PRIVATE_TO)
}

/** Until when the calendar says guests may be here, or null for not now. */
export function guestsUntil(items: Pick<TimelineItem, 'type' | 'title' | 'startTime' | 'endTime' | 'allDay'>[], now: Date): Date | null {
  let until: Date | null = null
  for (const e of items) {
    if (e.type !== 'event') continue
    const stays = SLEEPOVER.test(e.title)
    if (!stays && !COMPANY.test(e.title)) continue
    let end: Date
    if (e.allDay || !e.startTime) end = tomorrowMorning(now)
    else {
      if (now.getTime() < e.startTime.getTime() - HOUR) continue
      end = stays ? tomorrowMorning(e.startTime) : new Date((e.endTime ?? new Date(e.startTime.getTime() + 2 * HOUR)).getTime() + HOUR)
    }
    if (end > now && (!until || end > until)) until = end
  }
  return until
}

export function hasPrivateSteps(r: KidRoutines): boolean {
  return [r.wake, r.sleep, r.check].some((x) => x?.steps.some(isPrivateStep))
}

/** The routines without their private steps, counted without them too, so
 *  nothing on the screen hints that something is missing. */
export function withoutPrivateSteps(r: KidRoutines): KidRoutines {
  const strip = (x: KidRoutine | null): KidRoutine | null => {
    if (!x) return null
    const steps = x.steps.filter((s) => !isPrivateStep(s))
    return steps.length ? { ...x, steps, doneCount: steps.filter((s) => s.done).length } : null
  }
  const out = { wake: strip(r.wake), sleep: strip(r.sleep), check: strip(r.check) }
  const order: KidRoutineKind[] = r.showing === 'wake' ? ['wake', 'sleep', 'check'] : ['sleep', 'wake', 'check']
  return { ...out, showing: r.showing && out[r.showing] ? r.showing : order.find((k) => out[k]) ?? null }
}
