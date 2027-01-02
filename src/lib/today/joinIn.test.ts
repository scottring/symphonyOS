import { describe, expect, it } from 'vitest'
import type { ChangeOp } from '@/lib/canvas/changeCard'
import type { TimelineItem } from '@/types/timeline'
import { forPeople, peopleAfter, whyNot } from './joinIn'
import { buildLiveDay, type LiveCard } from './liveDay'
import { toMoments, type Moment, type Person } from './magicDay'
import type { Placed } from './magicTimeline'

const day = new Date(2027, 0, 9), start = new Date(2027, 0, 9, 15), end = new Date(2027, 0, 9, 17)
const people: Person[] = ['Dana', 'Sam', 'Mia', 'Liam'].map((name, i) => ({ id: name.toLowerCase(), name, initial: name[0], kid: i > 1, night: '#fff', day: '#000' }))
const moment = (title: string, who: string[], over: Partial<LiveCard> = {}): Moment =>
  toMoments([{ card: { kind: 'card', key: 'k', itemId: 'task-1', title, detail: '', start, end, hasEnd: true, room: '', small: false, done: false, drafted: false, people: who, ...over } as LiveCard, lane: 0, parts: [] } as unknown as Placed], people, 'sam')[0]
const task = { type: 'task' } as TimelineItem

describe('pulling a line onto a thing', () => {
  it('adds the one pulled and keeps everyone there, the ones its name put there too', () => {
    expect(peopleAfter(moment('Ice skating', ['sam']), 2, true, people, 'sam')).toEqual({ ids: ['sam', 'mia'] })
    expect(peopleAfter(moment('Ice skating with Liam', ['sam']), 2, true, people, 'sam')).toEqual({ ids: ['sam', 'mia', 'liam'] })
  })
  it('takes one off, and the people set by hand win over the name', () => {
    const both = moment('Ice skating with Mia and Liam', ['sam'])
    expect(both.who).toEqual([1, 2, 3])
    expect(peopleAfter(both, 3, false, people, 'sam')).toEqual({ ids: ['sam', 'mia'] })
    expect(moment('Ice skating with Mia and Liam', ['sam', 'mia']).who).toEqual([1, 2])
  })
  it('says so when it can’t: nobody left, or the name would put them straight back', () => {
    expect(peopleAfter(moment('Ice skating', ['sam']), 1, false, people, 'sam')).toMatchObject({ say: expect.stringContaining('Someone has to be on') })
    expect(peopleAfter(moment('Ice skating with Mia', ['sam']), 2, false, people, 'sam')).toMatchObject({ say: expect.stringContaining('still puts Mia on it') })
  })
  it('leaves ideas, finished things and waiting changes alone, in words', () => {
    expect(whyNot(moment('Skating', ['sam']), task, [])).toBeNull()
    expect(whyNot(moment('Skating', ['sam'], { done: true }), task, [])).toContain('already done')
    expect(whyNot(moment('Skating', ['sam'], { drafted: true }), task, [])).toContain('waiting')
    expect(whyNot({ ...moment('Bath', ['sam']), steps: [] }, task, [])).toContain('in words')
  })
  it('a new thing in the draft carries everyone who is going', () => {
    const op = { key: 'a', op: 'add', title: 'Skating', date: '2027-01-09', time: '15:00', assignee: 'sam', assigneeName: 'Sam' } as ChangeOp
    const two = forPeople(op, ['sam', 'mia'], people)
    expect(two).toMatchObject({ assignee: 'sam', assignees: ['sam', 'mia'], assigneeNames: ['Sam', 'Mia'] })
    const row = buildLiveDay({ day, items: [], todo: [], whoOf: () => ['sam'], set: { key: 's', title: '', state: 'proposed', ops: [two] } as never }).rows.find((r) => r.kind === 'card') as LiveCard
    expect(row.people).toEqual(['sam', 'mia'])
    expect(whyNot(moment('Skating', ['sam'], { itemId: undefined, key: row.key, drafted: true }), undefined, [two])).toBeNull()
    expect(forPeople(two, ['mia'], people)).toMatchObject({ assignee: 'mia', assigneeName: 'Mia', assignees: undefined })
  })
})
