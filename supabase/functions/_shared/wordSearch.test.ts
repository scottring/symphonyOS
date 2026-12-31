import { describe, expect, it } from 'vitest'
import { anyWordFilter, mergeHits, rankTasks, searchTerms, type NoteHit } from './wordSearch.ts'

describe('searchTerms', () => {
  it('keeps the telling words of a question, plurals as their singular', () => {
    expect(searchTerms("Where are Bo's profile drafts?")).toEqual([['bo'], ['profile'], ['draft']])
    expect(searchTerms('stories boxes glass')).toEqual([['story', 'storie'], ['box'], ['glass']])
  })
  it('falls back to every word when all are filler, and to none for punctuation', () => {
    expect(searchTerms('to do')).toEqual([['to'], ['do']])
    expect(searchTerms('?!')).toEqual([])
  })
  it('leaves nothing a filter could read as syntax', () => {
    expect(anyWordFilter(searchTerms('milk,id.eq.1) %_"\\'), ['title'])).toMatch(/^(title\.ilike\.%[a-z0-9]+%,?)+$/)
  })
})

describe('rankTasks', () => {
  const t = (id: string, title: string, more: object = {}) => ({ id, title, notes: null, ...more })
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id)
  it('drops a one-word match beside a full one, but keeps it when it is all there is', () => {
    const one = t('one', 'Read more books')
    expect(ids(rankTasks([one, t('both', 'Return library books')], 'library books'))).toEqual(['both'])
    expect(ids(rankTasks([one], 'library books'))).toEqual(['one'])
  })
  it('puts open before done, and a word before a piece of one', () => {
    const rows = [t('done', 'Art class', { completed: true }), t('piece', 'Start the car'), t('open', 'Art supplies')]
    expect(ids(rankTasks(rows, 'art'))).toEqual(['open', 'done'])
  })
  it('leaves an ordinary list as it was', () => {
    const rows = [t('b', 'B'), t('a', 'A', { completed: true })]
    expect(rankTasks(rows, '')).toBe(rows)
  })
})

it('mergeHits lists what both searches found first, once', () => {
  const n = (id: string, similarity?: number) => ({ id, title: id, content: '', vault_path: null, context: null, similarity }) as NoteHit
  const merged = mergeHits([n('w'), n('both')], [n('both', 0.5), n('m', 0.4)], 3)
  expect(merged.map((h) => h.id)).toEqual(['both', 'w', 'm'])
  expect(merged[0].similarity).toBe(0.5)
})
