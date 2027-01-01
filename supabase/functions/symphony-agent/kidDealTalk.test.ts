import { describe, expect, it } from 'vitest'
import { kidDealAsk, kidDealFromReply, kidDealRequest } from './kidDealTalk'

const body = { name: 'Liam', today: '2026-12-31', now: '19:40', deal: null, talk: [{ role: 'assistant', content: 'left over' }, { role: 'user', content: 'up until midnight, 30 minutes of screens' }] }

describe('kid_deal', () => {
  it('asks once, without a forced tool (Sonnet 5.5 refuses one)', () => {
    const req = kidDealRequest(kidDealAsk(body)!, 'm') as { messages: { content: string }[]; tool_choice: unknown }
    expect(req.messages).toHaveLength(1)
    expect(req.messages[0].content).toContain('up until midnight')
    expect(req.messages[0].content).toContain('"deal":null')
    expect(req.tool_choice).toMatchObject({ type: 'auto' })
  })
  it('always leaves the kid a way to come to a grown-up', () => {
    expect((kidDealRequest(kidDealAsk(body)!, 'm') as { system: string }).system).toMatch(/always_ok must always let the child come to a grown-up/)
  })
  it('tells a limit on screens from the reward (live, 2027-01-01: it dropped the limit)', () => {
    const req = kidDealRequest(kidDealAsk(body)!, 'm') as { system: string }
    expect(req.system).toContain('"I use up to 30 minutes of screens." It is not the reward')
    expect(JSON.stringify(req)).toContain('A limit on screens during the deal is a promise, never this')
  })
  it('carries the deal on screen, and refuses a request with nothing said', () => {
    const d = { title: 'Late', promises: ['I read', 7], always_ok: 'Ask', worth: 40, when: 'today', minutes_for: 'day_after' }
    expect(kidDealAsk({ ...body, deal: d })!.deal).toEqual({ ...d, promises: ['I read'] })
    for (const bad of [null, {}, { ...body, today: 'now' }, { ...body, talk: [] }]) expect(kidDealAsk(bad)).toBeNull()
  })
  it('takes the deal from the tool only, whole or not at all', () => {
    const input = { reply: 'Done.', promises: [] }
    expect(kidDealFromReply({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'show_deal', input }] })).toEqual(input)
    expect(kidDealFromReply({ stop_reason: 'max_tokens', content: [{ type: 'tool_use', name: 'show_deal', input }] })).toBeNull()
    expect(kidDealFromReply({ content: [{ type: 'text' }] })).toBeNull()
  })
})
