import { describe, expect, it } from 'vitest'
import { periodsShownOnPage, pinIsOnPage } from './periodsOnPage'

describe('periods a page already shows', () => {
  it('counts the week on /week', () => {
    expect(periodsShownOnPage('/week')).toEqual(['week'])
    expect(periodsShownOnPage('/workweek')).toEqual(['week'])
    expect(pinIsOnPage('/week', 'week')).toBe(true)
  })
  it('counts nothing on Today, Later or the library', () => {
    for (const path of ['/today', '/', '/later', '/inbox', '/notes']) {
      expect(periodsShownOnPage(path)).toEqual([])
      expect(pinIsOnPage(path, 'week')).toBe(false)
    }
  })
})
