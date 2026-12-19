import { describe, expect, it } from 'vitest'
import type { TripContext } from './context.ts'
import { lookMessages, SAVE_TOOL, TRAVEL_SKILL } from './travel.ts'

const ctx: TripContext = {
  trip: { id: 't1', title: 'Family trip', first: '2027-02-11', last: '2027-02-14', location: 'The city', scope: 'compound' },
  tz: 'America/New_York',
  legs: [{ id: 'c1', title: 'Train there', date: '2027-02-11T09:00-05:00', scope: 'compound', location: null }],
  sameDays: [{ id: 'o1', title: 'Water the plants', date: '2027-02-13T10:00-05:00', scope: 'individual' }],
  routines: [{ id: 'r1', title: 'Liam reads', scope: 'compound' }],
  school: [{ id: 's1', title: 'Class: no school for Mia on the Thursday', date: '2026-12-17', scope: 'compound' }],
  pastLists: [{ id: 'l1', title: 'Packing list', scope: 'individual', items: ['Toothbrush'] }],
  known: { household: '- the grandparents live nearby', personal: '- I like window seats' },
  today: '2026-12-19',
}

describe('lookMessages', () => {
  it('puts each fact in the user message with id, scope and date', () => {
    const { user, system } = lookMessages(ctx)
    expect(system).toBe(TRAVEL_SKILL)
    expect(user).toContain('[id o1] [scope individual] [date 2027-02-13T10:00-05:00] Water the plants')
    expect(user).toContain('[id s1] [scope compound] [date 2026-12-17]')
    expect(user).toContain('[id r1] [scope compound] Liam reads')
    expect(user).toContain('[id l1] [scope individual] Packing list: Toothbrush')
  })

  it('says which time zone the times are in', () => {
    expect(lookMessages(ctx).user).toContain('Times are in America/New_York')
  })

  it('keeps personal memory out of the household block, each with its own id and scope', () => {
    const { user } = lookMessages(ctx)
    const house = user.indexOf('[id memory:household] [scope compound]')
    const mine = user.indexOf('[id memory:personal] [scope individual]')
    expect(house).toBeGreaterThan(-1)
    expect(mine).toBeGreaterThan(house)
    expect(user.slice(house, mine)).toContain('the grandparents live nearby')
    expect(user.slice(house, mine)).not.toContain('window seats')
    expect(user.slice(mine)).toContain('window seats')
    expect(user.slice(mine)).toMatch(/private to this person/)
  })

  it('lists the suggestions already made, with status and drop reason, and asks to reuse their keys', () => {
    const { user } = lookMessages(ctx, [
      { key: 'eat:pizza', status: 'dropped', scope: 'compound', reason: 'Closed that week', payload: { title: 'Pizza by the river' } },
      { key: 'todo:museum', status: 'kept', scope: 'compound', reason: null, payload: { title: 'Museum' } },
      { key: 'pack', status: 'open', scope: 'compound', payload: { title: 'Pack' } },
    ])
    expect(user).toContain('[key eat:pizza] [scope compound] [status dropped] Pizza by the river (reason: Closed that week)')
    expect(user).toContain('[key todo:museum] [scope compound] [status kept] Museum')
    expect(user).toContain('[key pack] [scope compound] [status open] Pack')
    expect(user).toMatch(/reuse these keys/i)
    expect(user).toMatch(/never suggest again anything kept, dropped or done/i)
    expect(user).toMatch(/respect each drop reason/i)
  })
})

describe('TRAVEL_SKILL', () => {
  it.each([
    'Newest source wins', 'Standing arrangements are not issues', 'At most 3 ideas per part',
    'Zero is better than padding', 'start from their past lists', 'Health items go in a private group',
    'memory:household', 'memory:personal',
  ])('contains %s', (p) => expect(TRAVEL_SKILL).toContain(p))
})

describe('SAVE_TOOL', () => {
  it('is save_suggestions taking { items }', () => {
    expect(SAVE_TOOL.name).toBe('save_suggestions')
    expect(SAVE_TOOL.input_schema.required).toEqual(['items'])
  })
})

describe('earlier suggestions and privacy', () => {
  it('prints each earlier row with its scope, private ones marked, and an id to cite', () => {
    const { user } = lookMessages(ctx, [
      { key: 'hotel', status: 'open', scope: 'individual', payload: { title: 'Book a hotel' } },
      { key: 'museum', status: 'kept', scope: 'compound', payload: { title: 'Museum visit' } },
    ])
    expect(user).toContain('[id suggestion:hotel] [key hotel] [scope individual] [status open] (private to you) Book a hotel')
    expect(user).toContain('[id suggestion:museum] [key museum] [scope compound] [status kept] Museum visit')
    expect(user).not.toMatch(/Museum visit.*private to you/)
  })
})
