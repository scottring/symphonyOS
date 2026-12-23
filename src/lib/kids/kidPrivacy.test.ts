import { describe, expect, it } from 'vitest'
import type { KidRow, MemberDayModel } from '@/lib/wall/kidDayModel'
import { buildKidRoutines } from './kidPanelModel'
import { guestsUntil, isPrivateStep, isPrivateTime, withoutPrivateSteps } from './kidPrivacy'
import { KID_JOKES, KID_THEMES, jokeFor, themeFor } from './kidSurprise'

const at = (h: number, m = 0, d = 23) => new Date(2026, 11, d, h, m)
const row = (id: string, title: string, done = false): KidRow => ({ entityType: 'routine', id, title, done, timeOfDay: null, target: null })
const model: MemberDayModel = {
  needed: [], reading: null, school: null, homework: [], papers: [], notices: [], isEmpty: false,
  collections: [
    { id: 'bed', title: 'Kids Bedtime routine', timeOfDay: '19:30', rows: [row('t', 'Brush teeth', true), row('p', 'Pee', true), row('a', 'Pee alarm on')] },
    { id: 'l', title: 'Dry-night checklist', timeOfDay: null, rows: [row('n', 'Dry or wet?'), row('u', 'Pull-up in the downstairs trash')] },
  ],
  bands: { morning: [], afternoon: [], evening: [], anytime: [] },
}

describe('private steps', () => {
  it('are the pee, pull-up and dry-night ones, not every bathroom step', () => {
    for (const t of ['Pee', 'Pee alarm on', 'Bed alarm', 'Pull-up on', 'Pullups', 'Go potty', 'Wet sheets in the hamper']) expect(isPrivateStep({ title: t }), t).toBe(true)
    for (const t of ['Brush teeth', 'Shower', 'Hang up your wet towel', 'Drink water', 'Set your alarm', 'Speed read', 'Put your bag up']) expect(isPrivateStep({ title: t }), t).toBe(false)
  })
  it('show from 7pm to 9am only', () => {
    expect([6, 8, 9, 12, 18, 19, 23].map((h) => isPrivateTime(at(h)))).toEqual([true, true, false, false, false, true, true])
  })
  it('leave no gap in the counts, and a list of only private steps goes', () => {
    const got = withoutPrivateSteps(buildKidRoutines(model, 'k', at(20)))
    expect(got.sleep?.steps.map((s) => s.title)).toEqual(['Brush teeth'])
    expect(got.sleep?.doneCount).toBe(1)
    expect(got.check).toBeNull()
    expect(got.showing).toBe('sleep')
  })
})

describe('guests on the calendar', () => {
  const ev = (title: string, startTime: Date | null, endTime: Date | null = null, allDay = false) => ({ type: 'event' as const, title, startTime, endTime, allDay })
  it('hide from an hour before to an hour after', () => {
    const e = [ev('Playdate with Sam', at(18), at(20))]
    expect(guestsUntil(e, at(16, 30))).toBeNull()
    expect(guestsUntil(e, at(17, 15))).toEqual(at(21))
    expect(guestsUntil(e, at(21, 5))).toBeNull()
  })
  it('a sleepover and an all-day visit last until 9 the next morning', () => {
    expect(guestsUntil([ev('Sleepover', at(17), at(20))], at(22))).toEqual(at(9, 0, 24))
    expect(guestsUntil([ev('Cousins over', null, null, true)], at(12))).toEqual(at(9, 0, 24))
  })
  it('ordinary events and tasks are not company', () => {
    expect(guestsUntil([ev('Dentist', at(20), at(21)), { ...ev('Plan the party', at(20)), type: 'task' }], at(20))).toBeNull()
  })
})

describe('something new each day', () => {
  it('changes theme daily and tells every joke before repeating one', () => {
    const days = Array.from({ length: 32 }, (_, i) => new Date(2026, 11, 1 + i))
    for (let i = 1; i < KID_THEMES.length; i++) expect(themeFor('k', days[i])).not.toBe(themeFor('k', days[i - 1]))
    expect(new Set(days.map((d) => jokeFor('k', d, 'sleep').ask)).size).toBe(KID_JOKES.length)
  })
})
