import { describe, expect, it } from 'vitest'
import { addLine } from './remember.ts'

describe('What Symphony knows', () => {
  it('adds a fact as a line, once', () => {
    expect(addLine('', 'Gary is family')).toBe('- Gary is family')
    expect(addLine('- Gary is family', 'trips go in Travel')).toBe('- Gary is family\n- trips go in Travel')
    expect(addLine('- Gary is family\n', 'gary is family')).toBe('- Gary is family')
  })
})
