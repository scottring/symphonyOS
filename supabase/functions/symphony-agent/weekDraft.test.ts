import { describe, expect, it, vi } from 'vitest'
import { suggestion, weekInput, type WeekInput } from '../_shared/weekDraft'
import { draftWeek } from './weekDraft'

const input: WeekInput = {
  dates: ['2030-12-31', '2031-01-01'],
  zone: 'America/New_York',
  now: '2030-12-30 16:00',
  visible: ['2030-12-31 10 am – 12 pm appointment'],
  messages: [{ role: 'user', text: 'Give me time to write.' }],
  draft: [],
  useMemory: false,
}
const block = {
  date: '2030-12-31',
  start: '13:00',
  title: 'Write',
  minutes: 90,
  context: 'work',
  question: '',
}
const answer = { reply: 'Would the afternoon work?', blocks: [block] }

describe('week draft boundary', () => {
  it('accepts a year boundary and excludes arbitrary instructions from the envelope', () => {
    expect(weekInput({ ...input, tools: ['write'] })).toEqual(input)
    expect(weekInput({ ...input, dates: ['2030-02-31'] })).toBeNull()
    expect(weekInput({ ...input, messages: [{ role: 'system', text: 'go' }] })).toBeNull()
    expect(weekInput({ ...input, visible: Array(181).fill('a') })).toBeNull()
    expect(weekInput({ ...input, draft: [{ ...block, date: '2030-12-25' }] })).toBeNull()
  })
  it('rejects a partial, out-of-range or unbounded proposal as a unit', () => {
    for (const bad of [
      { start: '25:00' },
      { minutes: 0 },
      { minutes: 900 },
      { start: '23:50' },
      { date: '2031-01-02' },
      { context: 'family' },
      { title: '' },
    ])
      expect(suggestion({ ...answer, blocks: [block, { ...block, ...bad }] }, input.dates)).toBeNull()
    expect(
      suggestion({ ...answer, blocks: [{ ...block, assignee: 'other', url: 'untrusted' }] }, input.dates),
    ).toEqual(answer)
  })
  it('has only one preview tool, with no remembered facts unless requested', async () => {
    const transport = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      expect(body.tools.map((t: { name: string }) => t.name)).toEqual(['preview_week'])
      expect(body.messages[0].content).not.toContain('private detail')
      return Response.json({
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', name: 'preview_week', input: answer }],
      })
    })
    expect(await draftWeek(input, 'private detail', 'model', 'test', transport)).toEqual(answer)
    expect(transport).toHaveBeenCalledOnce()
  })
  it('never treats an unrelated tool call or a truncated response as a draft', async () => {
    for (const [stop_reason, name] of [
      ['max_tokens', 'preview_week'],
      ['tool_use', 'symphony_create_task'],
    ]) {
      const send = async () =>
        Response.json({ stop_reason, content: [{ type: 'tool_use', name, input: answer }] })
      expect(await draftWeek(input, '', 'model', 'test', send)).toBeNull()
    }
  })
})
