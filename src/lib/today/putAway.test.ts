import { describe, expect, it } from 'vitest'
import { awayIn } from './putAway'
import type { AwayRow } from './magicDay'

const row = (title: string, kind: AwayRow['kind'] = 'routine') => ({ id: title, title, kind }) as AwayRow
describe('awayIn', () => {
  it('finds the routine an answer says is on the day, by its name or the first part of it', () => {
    const away = [row('Family outing: walk or hike, with breakfast'), row('Water plants'), row('Call the plumber', 'task'), row('Stretch')]
    expect(awayIn('The routine "Family outing: walk or hike, with breakfast" is already on today.', away).map((a) => a.title)).toEqual([away[0].title])
    expect(awayIn('Your family outing fits at 8:00.', away)).toHaveLength(1)
    expect(awayIn('I can stretch the afternoon, call the plumber, or move the outing.', away)).toEqual([])
  })
})
