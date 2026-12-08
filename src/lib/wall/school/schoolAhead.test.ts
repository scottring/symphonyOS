import { describe, expect, it } from 'vitest'
import type { SchoolDigest } from '@/lib/schoolDigest/schoolDigests'
import { schoolAhead } from './schoolAhead'

const digest = (date: string, ...sections: { title: string; when?: string }[][]): SchoolDigest =>
  ({ id: date, date, label: date, toDoCount: 0, createdAt: new Date(), sections: sections.map((toDo, i) => ({ source: `s${i}`, toDo, goodToKnow: [], chatter: '' })) }) as unknown as SchoolDigest

// The shape of the week of 2026-12-07.
const conference = [{ title: 'Book a caregiver-teacher conference (optional)', when: 'Thu Dec 10, 3:30–5:30 p.m.' }]
const week = [
  digest('2026-12-07', conference, conference),
  digest('2026-12-06', [{ title: 'Sign up to volunteer at Holiday Bazaar', when: 'Thu Dec 17 & Fri Dec 18' }, { title: 'Donate gift items or décor for Bazaar' }]),
  digest('2026-12-05', [
    { title: 'Sign up to volunteer for the Holiday Bazaar', when: 'Thu Dec 17 & Fri Dec 18' },
    { title: 'Donate gifts or décor for the Holiday Bazaar', when: 'before Thu Dec 17' },
    { title: 'Winter craft fair after school', when: 'Thu Dec 10, 2:30–5:00pm' },
  ]),
]

describe('schoolAhead', () => {
  it('keeps a thing until its day, says it once, and puts what’s optional behind', () => {
    const got = schoolAhead(week, new Date(2026, 11, 8, 14))
    expect(got.map((g) => [g.when, g.title])).toEqual([
      ['Thu 2:30', 'Winter craft fair after school'],
      ['Thu 3:30', 'Book a caregiver-teacher conference (optional)'],
      ['Dec 17', 'Sign up to volunteer at Holiday Bazaar'],
      ['By Dec 17', 'Donate gifts or décor for the Holiday Bazaar'],
    ])
    expect(schoolAhead(week, new Date(2026, 11, 11, 8)).map((g) => g.title)).not.toContain('Winter craft fair after school')
  })

  it('never guesses a day for "next Thursday", and lets an undated ask go after three days', () => {
    const d = [digest('2026-12-07', [{ title: 'Fluency homework', when: 'next Thursday' }])]
    expect(schoolAhead(d, new Date(2026, 11, 8))[0]).toMatchObject({ when: 'Soon', inDays: null })
    expect(schoolAhead(d, new Date(2026, 11, 11))).toEqual([])
  })
})
