import { describe, expect, it } from 'vitest'
import { pairOf, saidOf, sameThing } from './sameThing'

const at = (title: string, h: number, m = 0) => ({ title, start: new Date(2027, 0, 9, h, m) })
const outing = at('Family outing: walk, bike ride or hike, with breakfast', 8)

describe('sameThing', () => {
  it('knows that day’s version of a routine by another name', () => {
    expect(sameThing(outing, at('Family walk', 8))).toBe(true)
    expect(sameThing(outing, at('Family hike', 10, 30))).toBe(true)
    expect(sameThing(at('Dinner', 18), at('Dinner with Sam and Ana', 18, 30))).toBe(true)
    expect(sameThing(at('Walks', 9), at('Walking', 9))).toBe(true)
  })
  it('leaves different things alone', () => {
    expect(sameThing(outing, at('Family walk', 16))).toBe(false)
    expect(sameThing(at('Family outing', 8), at('Family dinner', 8))).toBe(false)
    expect(sameThing(at('Walk the dog', 8), at('Family walk', 8))).toBe(false)
    expect(sameThing(at('Dinner', 18), at('Buy snacks for dinner', 17, 30))).toBe(false)
    expect(sameThing(at('Dinner', 18), at('Dinner', 12))).toBe(false)
  })
  it('remembers what they said about a pair, whatever the punctuation', () => {
    const all = [pairOf('apart', 'r1', 'Family walk!')]
    expect(saidOf(all, 'r1', 'family walk')).toBe('apart')
    expect(saidOf(all, 'r2', 'family walk')).toBeUndefined()
    expect(pairOf('same', 'r1', 'x').day).toBeNull()
  })
})
