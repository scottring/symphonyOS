// "Which planning ritual is overdue, and by how much" — the state-aware successor
// to getDueSession's day-of-week check.
//
// getDueSession (lib/cadence/config.ts) answers "is today the anchor day". That
// fires on Sunday whether or not last Sunday's session ever happened, and it has
// no idea a month was skipped. This answers the question the assistant actually
// needs: is the CURRENT period's ritual undone, and how late is it?
//
// Completion comes from planning_sessions rows, keyed `${horizon}:${period_token}`.
// Token formats must match lib/cadence/config.ts exactly — that module is
// canonical for them.

import type { CadenceConfig, SessionHorizon } from '@/lib/cadence/config'
import { weekStartAnchor, weekToken } from '@/lib/cadence/config'

export interface CadenceOverdue {
  kind: SessionHorizon
  token: string
  /** Human label for the CTA, matching DueSession.label wording. */
  label: string
  /** Whole weeks between the period's anchor and now. 0 = due, not yet late. */
  weeksLate: number
}

/**
 * planning_sessions.horizon uses a different vocabulary than the cadence config's
 * SessionHorizon. Keep the mapping here so only one place knows both.
 */
export const PLANNING_HORIZON_BY_KIND: Record<SessionHorizon, string> = {
  week: 'weekly',
  month: 'monthly',
  season: 'seasonal',
  year: 'annual',
}

const KIND_BY_PLANNING_HORIZON: Record<string, SessionHorizon> = Object.fromEntries(
  Object.entries(PLANNING_HORIZON_BY_KIND).map(([kind, horizon]) => [horizon, kind]),
) as Record<string, SessionHorizon>

/**
 * A planning_sessions row is NOT evidence the ritual happened: usePlanningSession
 * lazily CREATES the row as soon as a wizard is opened, and `stepIndex` is written
 * on the first navigation. So "opened it and bailed" would otherwise silence the
 * nudge forever.
 *
 * Substantive = a saved session (notes.savedAt), or at least one non-empty
 * answer that isn't bookkeeping.
 */
// `periodReview`: a review by hand (usePeriodReview) looks back; it plans
// nothing. (`review`, an older wizard's answer, still counts.)
const BOOKKEEPING_KEYS = new Set(['stepIndex', 'periodReview'])

export function isSessionSubstantive(notes: unknown): boolean {
  if (!notes || typeof notes !== 'object') return false
  // A SAVED session (guided planning stamps savedAt only on Save) is done,
  // even when both reflections were left blank — the plan itself was made.
  const savedAt = (notes as { savedAt?: unknown }).savedAt
  if (typeof savedAt === 'string' && savedAt.trim()) return true
  return Object.entries(notes as Record<string, unknown>).some(([key, value]) => {
    if (BOOKKEEPING_KEYS.has(key)) return false
    if (typeof value === 'string') return value.trim().length > 0
    return value !== undefined && value !== null && value !== false
  })
}

/**
 * Build the completed-token set `computeCadenceOverdue` expects, from
 * planning_sessions rows. Rows that were merely opened are excluded.
 */
export function completedCadenceTokens(
  rows: Array<{ horizon: string; period_token: string; notes?: unknown }>,
): Set<string> {
  const set = new Set<string>()
  for (const row of rows) {
    const kind = KIND_BY_PLANNING_HORIZON[row.horizon]
    if (!kind) continue // 'daily' has no cadence ritual of its own
    if (!isSessionSubstantive(row.notes)) continue
    set.add(`${kind}:${row.period_token}`)
  }
  return set
}

const WEEK_MS = 7 * 86_400_000

function wholeWeeksSince(anchor: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - anchor.getTime()) / WEEK_MS))
}

/**
 * The configured season containing `now`: its token (mirrors seasons.ts's
 * seasonToken, "2026-fall") and its start date. Used to be the meteorological
 * four; now the household's own boundaries.
 */
/** Returns null when this week's ritual is already recorded, or nudges are off. */
export function computeCadenceOverdue(
  config: CadenceConfig,
  now: Date,
  completedTokens: Set<string>,
): CadenceOverdue | null {
  if (config.weeklyNudgeEnabled) {
    const wToken = weekToken(now, config.weekStartsOn)
    if (!completedTokens.has(`week:${wToken}`)) {
      return {
        kind: 'week', token: wToken, label: 'the week',
        weeksLate: wholeWeeksSince(weekStartAnchor(now, config.weekStartsOn), now),
      }
    }
  }

  return null
}
