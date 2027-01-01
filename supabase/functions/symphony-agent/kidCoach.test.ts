import { describe, expect, it } from 'vitest'
import { coachFacts, kidCoachAsk, kidCoachFromReply, kidCoachRequest, readCoach } from './kidCoach'

const KID = '11111111-2222-4333-8444-555555555555'
const body = { kid: KID, today: '2027-01-02', now: '07:15', talk: [{ role: 'assistant', content: 'left over' }, { role: 'user', content: 'help me plan today' }] }
const TZ = 'America/New_York'
const rows = {
  days: [
    { day: '2027-01-02', earns_for: '2027-01-02', tomorrow: '', blocks: [{ id: 'a', start: '08:00', what: 'Breakfast', goal: '', earns: true }, { id: 'z', start: '20:00', what: 'Bed', goal: '', earns: false }] },
    { day: '2027-01-01', earns_for: '2027-01-02', tomorrow: '', blocks: [{ id: 'b', start: '18:00', what: 'Dinner', goal: '', earns: true }] },
  ],
  marks: [{ day: '2027-01-02', block_id: 'a', minutes: 20 }, { day: '2027-01-01', block_id: 'b', minutes: 10 }],
  deals: [{ id: 'd', day: '2027-01-01', earns_for: '2027-01-02', title: 'Late night', promises: [], worth: 20, outcome: 'help' }],
  notes: [{ day: '2027-01-01', note: 'Ball first helped.' }],
  events: [
    { title: 'Planning', start_time: '2027-01-02T14:00:00Z', end_time: '2027-01-02T19:00:00Z', all_day: false },
    { title: 'Late call', start_time: '2027-01-03T02:00:00Z', end_time: '2027-01-03T03:00:00Z', all_day: false },
    { title: 'Holiday', start_time: '2027-01-02T00:00:00Z', end_time: '2027-01-03T00:00:00Z', all_day: true },
  ],
}

describe('kid_coach', () => {
  it('looks up the day, the minutes from everywhere, and the calendar in local time', () => {
    const f = coachFacts(rows, '2027-01-02', TZ) as { today: { screen_minutes_earned: number; parent_calendar: string[]; plan: { blocks: { minutes: number | null }[] } }; tomorrow: { parent_calendar: string[] }; parents_notes: string[] }
    expect(f.today.screen_minutes_earned).toBe(40)
    expect(f.today.plan.blocks[0].minutes).toBe(20)
    expect(f.today.parent_calendar.join(' ')).toMatch(/9:00.AM to 2:00.PM: Planning.*9:00.PM to 10:00.PM: Late call.*All day: Holiday/)
    expect(f.tomorrow.parent_calendar).toEqual([])
    expect(f.parents_notes).toEqual(['2027-01-01: Ball first helped.'])
  })
  it('reads only the signed-in parent’s calendar, and nothing for a kid they can’t see', async () => {
    const eqs: unknown[][] = []
    const db = (kid: unknown) => ({ from: (t: string) => { const q: Record<string, unknown> = {}; for (const m of ['select', 'gte', 'lte', 'lt', 'gt', 'order']) q[m] = () => q; q.eq = (...a: unknown[]) => { eqs.push([t, ...a]); return q }; q.maybeSingle = async () => ({ data: kid }); q.limit = async () => (t === 'kid_deals' ? { data: null, error: {} } : { data: [] }); return q } })
    expect(await readCoach(db(null), kidCoachAsk(body)!, 'me', TZ)).toBeNull()
    const got = await readCoach(db({ name: 'Liam K' }), kidCoachAsk(body)!, 'me', TZ)
    expect(got).toMatchObject({ name: 'Liam', unread: ['deals'] })
    expect(eqs).toContainEqual(['calendar_events', 'user_id', 'me'])
  })
  it('sends the facts and the unsaved draft with the last words only, with no forced tool', () => {
    const ask = kidCoachAsk({ ...body, draft: { note: 'x' } })!
    const req = kidCoachRequest(ask, { name: 'Liam', facts: {}, unread: ['the calendar'] }, 'Bed is at 8.', 'm') as { messages: { content: string }[]; tool_choice: unknown; system: string }
    expect(req.messages).toHaveLength(1)
    for (const s of ['help me plan today', '"note":"x"', 'could_not_read', 'Bed is at 8.', 'Saturday']) expect(req.messages[0].content).toContain(s)
    expect(req.tool_choice).toMatchObject({ type: 'auto' })
    expect(req.system).toMatch(/Never put the parents' appointments, health, money/)
    expect(req.system).toContain('add up to two hours or less')
    expect(req.system).toMatch(/always_ok always lets the child come to a grown-up/)
  })
  it('refuses a bad kid, no words, or a huge draft', () => {
    expect(kidCoachAsk({ ...body, kid: 'x' })).toBeNull()
    expect(kidCoachAsk({ ...body, talk: [] })).toBeNull()
    expect(kidCoachAsk({ ...body, draft: { x: 'y'.repeat(13_000) } })).toBeNull()
  })
  it('hands the day back in the page’s words', () => {
    const reply = (input: unknown) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'answer', input }] })
    expect(kidCoachFromReply(reply({ reply: 'Here.', day: { when: 'today', blocks: [], day_after: 'Home', minutes_for: 'day_after' } }))).toMatchObject({ day: { when: 'today', tomorrow: 'Home', earns_for: 'tomorrow' } })
    expect(kidCoachFromReply(reply({ reply: ' ' }))).toBeNull()
    expect(kidCoachFromReply({ content: [{ type: 'text' }] })).toBeNull()
  })
})
