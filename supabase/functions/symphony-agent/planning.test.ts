import { expect, it } from 'vitest'
import { planningWeekStart } from './planning'

it('starts the week on the household’s own day', () => {
  expect(planningWeekStart('2026-12-16', 6)).toBe('2026-12-12')
  expect(planningWeekStart('2026-12-16', 0)).toBe('2026-12-13')
  expect(planningWeekStart('2026-12-16', 1)).toBe('2026-12-14')
  expect(() => planningWeekStart('2026-12-16', 3)).toThrow()
})
