import { describe, it, expect } from 'vitest'
import { planningNudge, type PlanningNudgeResult } from '@/lib/planning/nudges'

const nudge = (now: Date, completed: string[] = [], dismissedToken: string | null = null): PlanningNudgeResult | null =>
  planningNudge({ now, weekStartsOn: 0, completed: new Set(completed), dismissedToken })

const SAT = new Date(2026, 8, 26, 9)
const TUE = new Date(2026, 8, 29, 9)
const week = { token: '2026-9-27', text: "The week of Sep 27 – Oct 3 isn't planned yet.", cta: 'Plan the week →' }

describe('planningNudge', () => {
  it('Saturday nudges NEXT week', () => expect(nudge(SAT)).toEqual({ ...week, to: '/week?start=2026-09-27' }))
  it('Tuesday nudges the CURRENT week and opens its deck', () =>
    expect(nudge(TUE)).toEqual({ ...week, to: '/week?view=alongside&date=2026-09-27&start=2026-09-27&review=1' }))
  it('a planned week is silent, under either token prefix', () => {
    expect(nudge(SAT, ['weekly:2026-9-27'])).toBeNull()
    expect(nudge(SAT, ['week:2026-9-27'])).toBeNull()
  })
  it('a dismissed week is silent', () => expect(nudge(SAT, [], '2026-9-27')).toBeNull())
  it('mid-week there is nothing to say, whatever month or year it is', () => {
    expect(nudge(new Date(2026, 8, 16, 9))).toBeNull()
    expect(nudge(new Date(2026, 11, 23, 9))).toBeNull()
  })
})
