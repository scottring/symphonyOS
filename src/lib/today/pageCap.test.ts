import { describe, it, expect } from 'vitest'
import { DEFAULT_SECTION_CAP } from './pageCap'

describe('capItems', () => {

  it('exports a sane default', () => {
    expect(DEFAULT_SECTION_CAP).toBeGreaterThan(0)
  })
})
