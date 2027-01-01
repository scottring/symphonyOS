import { beforeEach, expect, it } from 'vitest'
import { handledLines, lineAsTitle, namedOn, prepLines, saveHandled } from './prepLines'

beforeEach(() => localStorage.clear())
it('finds what a line names in full, and guesses at nothing less', () => {
  const items = [{ title: 'Call' }, { title: 'Skating' }, { title: 'Skating lessons' }, { title: 'Meet Robin' }]
  expect(namedOn('Leave at 4:40 for Mia’s skating lessons.', items)?.title).toBe('Skating lessons')
  expect(namedOn('Call about the skating rink.', items)).toBeUndefined()
  expect(namedOn('Meet Robinson at noon.', items)).toBeUndefined()
})
it('takes only the full stop off a title', () => expect(lineAsTitle('Call at 4 P.M. today. ')).toBe('Call at 4 P.M. today'))
it('leaves out what could not be checked', () => {
  expect(prepLines({ day: 'A', prepared: null, sections: [{ name: 'Heads up', lines: ['B', 'A'] }, { name: 'Couldn’t check', lines: ['C'] }] })).toEqual(['A', 'B'])
})
it('keeps handled lines by person and day, for a few days, and survives damage', () => {
  for (let d = 1; d <= 6; d++) saveHandled('u1', `2027-01-0${d}`, ['x'])
  expect(handledLines('u1', '2027-01-06')).toEqual(['x'])
  expect(handledLines('u1', '2027-01-01')).toEqual([])
  expect(handledLines('u2', '2027-01-06')).toEqual([])
  localStorage.setItem('symphony-prep-handled:u1', '[oops')
  expect(handledLines('u1', '2027-01-06')).toEqual([])
})
