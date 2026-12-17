import { describe, it, expect } from 'vitest'
import { connectedDestination, defaultPlanningDestination } from './connectedDestination'

describe('connected navigation', () => {
  it('keeps the viewed period and enters its connected surface', () => {
    expect(connectedDestination('/week?date=2026-10-04', '')).toBe('/week?date=2026-10-04&view=alongside')
    expect(connectedDestination('/today', '?workspace=1')).toBe('/today?view=alongside')
  })
  it('carries the workspace into supporting pages', () => {
    expect(connectedDestination('/later', '?view=alongside')).toBe('/later?workspace=1')
    expect(connectedDestination('/contacts', '?view=alongside')).toBe('/contacts?workspace=1')
  })
  it('upgrades old bookmarks, preserving date and other query parameters', () => {
    expect(defaultPlanningDestination('/week', '?date=2026-10-12&task=abc')).toBe('/week?date=2026-10-12&task=abc&view=alongside')
    expect(defaultPlanningDestination('/week', '?view=alongside')).toBeNull()
    for (const path of ['/later', '/wall-v2', '/settings']) expect(defaultPlanningDestination(path, '')).toBeNull()
  })
})
