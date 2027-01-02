import { describe, expect, it } from 'vitest'
import { planMoved } from './planMoved'

const plan = { blocks: [{ id: 'a', start: '09:00', what: 'Reading', goal: 'I pick a book.', earns: true }], tomorrow: '', earnsFor: '2027-01-05', marks: {} }
describe('planMoved', () => {
  it('notices new words, a new mark, and a plan that appeared or went away', () => {
    expect(planMoved({ ...plan, blocks: [...plan.blocks] }, plan)).toBe(false)
    expect(planMoved({ ...plan, blocks: [{ ...plan.blocks[0], prize: 'I pick lunch.' }] }, plan)).toBe(true)
    expect(planMoved({ ...plan, marks: { a: 20 } }, plan)).toBe(true)
    expect(planMoved(plan, null)).toBe(true)
    expect(planMoved(undefined, plan)).toBe(true)
    expect(planMoved(undefined, null)).toBe(false)
  })
})
