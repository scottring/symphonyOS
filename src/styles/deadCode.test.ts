import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Final review (2026-11-04): dead code from the paper-style horizons work is
// gone and stays gone — the orphaned "Move under…" menu and Today aside
// selectors, and (2027-01-01) every older version of Today, Week and the wall.
function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return cssFiles(p)
    return p.endsWith('.css') ? [p] : []
  })
}

function codeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return codeFiles(p)
    return /\.tsx?$/.test(p) && !/\.test\./.test(p) ? [p] : []
  })
}

describe('dead code stays deleted', () => {
  it('no stylesheet styles .plan-move* or .today-aside', () => {
    for (const f of cssFiles('src')) {
      const css = readFileSync(f, 'utf8')
      expect(css, f).not.toMatch(/\.plan-move\b|\.plan-move-/)
      expect(css, f).not.toMatch(/\.today-aside\b/)
    }
  })
  it('the old page versions are gone: nothing can switch back to them', () => {
    for (const f of [
      'plan/v2/WeekV2', 'plan/v2/WeekListV2', 'plan/v2/MonthLink', 'home/CascadingRiverView', 'home/WeekView', 'home/MonthView',
      'home/HomeHeader', 'home/week/WeekJournal', 'schedule/ScheduleItem', 'schedule/TodaySectionList', 'place/PlaceScenery',
    ]) expect(existsSync(`src/components/${f}.tsx`), f).toBe(false)
  })
  it('no code reads the settings that used to bring an old page back', () => {
    for (const f of codeFiles('src')) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/symphony-today-look|symphony-week-v2|symphony-plan-v2['"]|VITE_PLAN_V2/)
    }
  })
})
