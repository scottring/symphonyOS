import { describe, expect, it } from 'vitest'
import { kidDayAsk, kidDayFromReply, kidDayRequest } from './kidDayTalk'

const body = {
  name: 'Kaleb', today: '2026-12-31', now: '17:20', day: '2026-12-31', tomorrow: '', earnsFor: 'tomorrow',
  plan: [{ id: 'a', start: '18:00', what: 'Dinner', goal: '', earns: true, minutes: null }],
  talk: [{ role: 'assistant', content: 'left over' }, { role: 'user', content: 'push dinner to 6:30' }],
}

describe('kid_day', () => {
  it('asks one question with the day on screen, and must answer with a day', () => {
    const req = kidDayRequest(kidDayAsk(body)!, 'm') as { messages: { role: string; content: string }[]; tool_choice: unknown; tools: { name: string }[] }
    expect(req.messages).toHaveLength(1)
    expect(req.messages[0].content).toContain('"now":"17:20"')
    expect(req.messages[0].content).toContain('push dinner to 6:30')
    // Sonnet 5.5 answers a forced tool_choice with a 400 (2026-12-31).
    expect(req.tool_choice).toMatchObject({ type: 'auto' })
    expect(req.tools).toHaveLength(1)
    // "Tomorrow" misread a day planned ahead and moved its minutes (2026-12-31).
    expect(req.messages[0].content).toContain('"minutes_for":"day_after"')
    expect(req.messages[0].content).not.toContain('earnsFor')
  })
  it('refuses a request with no day or nothing said', () => {
    for (const bad of [null, {}, { ...body, now: '5pm' }, { ...body, day: 'today' }, { ...body, talk: [] }, { ...body, talk: [{ role: 'user', content: ' ' }] }, { ...body, talk: [...body.talk, { role: 'assistant', content: 'ok' }] }]) expect(kidDayAsk(bad)).toBeNull()
  })
  it('takes the day from the tool only, whole or not at all', () => {
    const day = { reply: 'Done.', blocks: [], day_after: 'School', minutes_for: 'same_day' }
    expect(kidDayFromReply({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'show_day', input: day }] })).toEqual({ reply: 'Done.', blocks: [], tomorrow: 'School', earns_for: 'today' })
    expect(kidDayFromReply({ stop_reason: 'max_tokens', content: [{ type: 'tool_use', name: 'show_day', input: day }] })).toBeNull()
    expect(kidDayFromReply({ content: [{ type: 'text' }] })).toBeNull()
  })
})
