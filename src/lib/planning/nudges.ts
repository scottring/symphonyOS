// "Is this week planned yet?" — one quiet line on Today, decided in one pure
// function. Guidance only: a nudge navigates, it never writes. Outside its
// window the answer is null.
//
// Completion comes from the household's saved planning_sessions, as a set of
// `${horizon}:${period_token}` strings, under either prefix ('weekly' from
// planning_sessions, 'week' from completedCadenceTokens).

import type { WeekStart } from '@/lib/cadence/config'
import { deckWeekUrl } from '@/lib/planning/deck'
import { weekStartAnchor, localYmd } from '@/lib/cadence/config'
import { formatWeekRangeShort } from '@/lib/dateHelpers'

export interface PlanningNudgeResult {
  /** The period token a dismissal is scoped to. */
  token: string
  text: string
  cta: string
  to: string
}

export interface PlanningNudgeInput {
  now: Date
  weekStartsOn: WeekStart
  /** `${horizon}:${period_token}` for every saved session in the household. */
  completed: ReadonlySet<string>
  dismissedToken: string | null
}

function weekTokenOf(anchor: Date): string {
  return `${anchor.getFullYear()}-${anchor.getMonth() + 1}-${anchor.getDate()}`
}

export function planningNudge({ now, weekStartsOn, completed, dismissedToken }: PlanningNudgeInput): PlanningNudgeResult | null {
  const week = weekCandidate(now, weekStartsOn)
  if (!week || dismissedToken === week.token) return null
  return completed.has(`weekly:${week.token}`) || completed.has(`week:${week.token}`) ? null : week
}

/** Saturday/Sunday → the coming week; Monday/Tuesday → the week just started. */
function weekCandidate(now: Date, weekStartsOn: WeekStart): PlanningNudgeResult | null {
  const dow = now.getDay()
  let anchor: Date | null = null
  if (dow === 6 || dow === 0) {
    anchor = weekStartAnchor(new Date(now.getTime() + 7 * 86_400_000), weekStartsOn)
  } else if (dow === 1 || dow === 2) {
    anchor = weekStartAnchor(now, weekStartsOn)
  }
  if (!anchor) return null

  // The page opens on the current week, so a week that is not the current one
  // has to say which.
  const current = weekStartAnchor(now, weekStartsOn)
  const to = anchor.getTime() === current.getTime() ? deckWeekUrl(current) : `/week?start=${localYmd(anchor)}`

  return {
    token: weekTokenOf(anchor),
    text: `The week of ${formatWeekRangeShort(anchor)} isn't planned yet.`,
    cta: 'Plan the week →',
    to,
  }
}
