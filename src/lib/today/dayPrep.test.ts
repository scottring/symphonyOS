import { describe, expect, it } from 'vitest'
import { parseDayPrep, prepPath } from './dayPrep'

const front = { type: 'day-prep', date: '2027-01-05', prepared: '2027-01-04 20:03' }
const body = `# Prep for Tuesday, January 5

## The day
A full afternoon.

## Heads up
- **Skating** and [pickup](https://example.com) overlap at 5:15 PM.
- Two
- Three
- Four
- Five

## If there's room
- [ ] Return the library books.

## Something else
- Not shown.
`
describe('parseDayPrep', () => {
  it('reads the sentence and its sections, in plain words', () => {
    const p = parseDayPrep(body, front, '2027-01-05')!
    expect(p.day).toBe('A full afternoon.')
    expect(p.sections.map((s) => s.name)).toEqual(['Heads up', 'If there’s room'])
    expect(p.sections[0].lines).toHaveLength(4)
    expect(p.sections[0].lines[0]).toBe('Skating and pickup overlap at 5:15 PM.')
    expect(p.sections[1].lines).toEqual(['Return the library books.'])
    expect(p.prepared).toEqual(new Date(2027, 0, 4, 20, 3))
  })
  it('never shows another day’s prep, or an empty one', () => {
    expect(parseDayPrep(body, { ...front, date: '2027-01-04' }, '2027-01-05')).toBeNull()
    expect(parseDayPrep('# Prep', front, '2027-01-05')).toBeNull()
    expect(parseDayPrep(null, null, '2027-01-05')).toBeNull()
  })
  it('still reads a note whose front matter is missing', () => {
    expect(parseDayPrep(body, null, '2027-01-05')?.prepared).toBeNull()
  })
  it('names the file Hermes writes', () => expect(prepPath('2027-01-05')).toBe('daily/2027-01-05-prep.md'))
})
