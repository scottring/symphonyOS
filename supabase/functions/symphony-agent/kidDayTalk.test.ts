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
    expect(req.tool_choice).toEqual({ type: 'tool', name: 'show_day' })
    expect(req.tools).toHaveLength(1)
  })
  it('refuses a request with no day or nothing said', () => {
    for (const bad of [null, {}, { ...body, now: '5pm' }, { ...body, day: 'today' }, { ...body, talk: [] }, { ...body, talk: [{ role: 'user', content: ' ' }] }, { ...body, talk: [...body.talk, { role: 'assistant', content: 'ok' }] }]) expect(kidDayAsk(bad)).toBeNull()
  })
  it('takes the day from the tool only, whole or not at all', () => {
    const day = { reply: 'Done.', blocks: [] }
    expect(kidDayFromReply({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'show_day', input: day }] })).toEqual(day)
    expect(kidDayFromReply({ stop_reason: 'max_tokens', content: [{ type: 'tool_use', name: 'show_day', input: day }] })).toBeNull()
    expect(kidDayFromReply({ content: [{ type: 'text' }] })).toBeNull()
  })
})
