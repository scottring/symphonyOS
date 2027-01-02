import { describe, expect, it } from 'vitest'
import type { TimelineItem } from '@/types/timeline'
import { agendaEntries } from './agenda'
import { routineClashes } from './routineClash'

const at = (h: number, m = 0) => new Date(2026, 11, 22, h, m)
const item = (o: Partial<TimelineItem>) => ({ startTime: null, endTime: null, completed: false, ...o }) as TimelineItem
const pickup = (o: Partial<TimelineItem> = {}) => item({ id: 'routine-ffg', type: 'routine', title: 'Pick up from FFG', startTime: at(17, 15), owners: ['scott'], originalRoutine: { id: 'ffg' } as TimelineItem['originalRoutine'], ...o })
const skating = (o: Partial<TimelineItem> = {}) => item({ id: 'task-sk', type: 'task', title: 'Ice skating', startTime: at(16, 30), endTime: at(17, 30), owners: ['scott'], ...o })
const find = (...items: TimelineItem[]) => routineClashes(agendaEntries(items), (i) => i.owners ?? [])

describe('routineClashes', () => {
  it('names the thing a routine starts in the middle of', () => {
    expect(find(pickup(), skating()).get('routine-ffg')).toEqual({ with: 'Ice skating', start: at(16, 30), end: at(17, 30) })
  })
  it('marks that day’s version of the routine instead of warning about it', () => {
    const alike = (r: TimelineItem, o: TimelineItem) => r.title.includes('FFG') && o.title === 'Ice skating'
    expect(routineClashes(agendaEntries([pickup(), skating()]), (i) => i.owners ?? [], alike).get('routine-ffg')).toMatchObject({ with: 'Ice skating', same: true })
    expect(routineClashes(agendaEntries([pickup(), skating()]), (i) => i.owners ?? [], () => false).get('routine-ffg')).not.toHaveProperty('same')
  })
  it('leaves alone other people’s things, and things nobody is named on', () => {
    expect(find(pickup(), skating({ owners: ['iris'] })).size).toBe(0)
    expect(find(pickup(), skating({ owners: [] })).size).toBe(0)
  })
  it('does not call free time, a finished thing, or a bare time a clash', () => {
    expect(find(pickup(), skating({ isFree: true })).size).toBe(0)
    expect(find(pickup(), skating({ completed: true })).size).toBe(0)
    expect(find(pickup(), skating({ endTime: null })).size).toBe(0)
  })
  it('says nothing once the routine is done or skipped, or when one ends as the other begins', () => {
    expect(find(pickup({ completed: true }), skating()).size).toBe(0)
    expect(find(pickup({ skipped: true }), skating()).size).toBe(0)
    expect(find(pickup({ startTime: at(17, 30) }), skating()).size).toBe(0)
  })
})
