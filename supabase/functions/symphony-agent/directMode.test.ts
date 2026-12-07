import { describe, expect, it } from 'vitest'
import { CARD_TOOLS, directSection, isDirect, toolsForDirect } from './directMode'

const tools = [{ name: 'symphony_create_task' }, { name: 'symphony_propose_changes' }, { name: 'symphony_point' }, { name: 'symphony_list_tasks' }]

describe('direct mode (a client with no change card)', () => {
  it('applies only when the client says cards: false, on a plain turn', () => {
    expect(isDirect(false, null, false)).toBe(true)
    for (const cards of [undefined, null, true, 0, 'false']) expect(isDirect(cards, null, false)).toBe(false)
  })

  it('never applies on the wall, in onboarding or in a guided step, whose writes wait for the card', () => {
    for (const surface of ['wall', 'onboarding', 'onboarding_activity']) expect(isDirect(false, surface, false)).toBe(false)
    expect(isDirect(false, null, true)).toBe(false)
  })

  it('drops the tools only a page can save or show, and leaves every other turn the very same', () => {
    expect(toolsForDirect(tools, true).map((t) => t.name)).toEqual(['symphony_create_task', 'symphony_list_tasks'])
    expect(toolsForDirect(tools, false)).toBe(tools)
    expect(CARD_TOOLS.has('symphony_create_task')).toBe(false)
    expect(directSection(false)).toBe('')
    expect(directSection(true)).toContain('There is no change card')
    // Bench, 2026-12-07: an appointment with no calendar to go on was left unsaved.
    expect(directSection(true)).toContain('Do not leave it unsaved to ask')
  })
})
