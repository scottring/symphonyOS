import { describe, it, expect } from 'vitest'
import { pathForView } from './useDesktopBridge'

describe('pathForView', () => {
  it('maps shell views to router paths', () => {
    expect(pathForView('today')).toBe('/')
    expect(pathForView('week')).toBe('/week')
    expect(pathForView('later')).toBe('/later')
    // An older Mac shell still has these in its menu.
    for (const old of ['month', 'season', 'year']) expect(pathForView(old)).toBe('/later')
    expect(pathForView('inbox')).toBe('/inbox')
    expect(pathForView('routines')).toBe('/routines')
  })
  it('ignores the retired Projects item an older shell may still send', () => {
    expect(pathForView('projects')).toBeNull()
  })
  it('returns null for unknown views', () => {
    expect(pathForView('nonsense')).toBeNull()
  })
})
