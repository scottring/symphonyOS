import { describe, it, expect } from 'vitest'
import { MORE_GROUPS, isDestinationActive } from './moreDestinations'

const all = MORE_GROUPS.flatMap(([, items]) => items)

describe('the More menu', () => {

  it('marks the guide active while it is open', () => {
    expect(isDestinationActive('/guide', '/guide')).toBe(true)
    expect(isDestinationActive('/guide', '/today')).toBe(false)
  })

  it('keeps every destination reachable and unique', () => {
    const routes = all.map((d) => d.route)
    expect(new Set(routes).size).toBe(routes.length)
    for (const d of all) expect(d.route.startsWith('/')).toBe(true)
  })
})
