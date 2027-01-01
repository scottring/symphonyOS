import { describe, expect, it, vi } from 'vitest'
import { NO_DRAFT, applyTalk, draftForModel, isEmpty, joinNote, saveTalk, type TalkSaved } from './kidTalk'

const saved: TalkSaved = {
  today: '2027-01-02',
  days: [{ day: '2027-01-02', earnsFor: '2027-01-02', tomorrow: 'Home', marks: { a: 20 }, blocks: [{ id: 'a', start: '09:00', what: 'Build', goal: '', earns: true }, { id: 'b', start: '12:00', what: 'Lunch', goal: 'I clear my place.', earns: true }, { id: 'z', start: '20:00', what: 'Bed', goal: '', earns: false }] }],
  deals: [{ id: 'd1', day: '2027-01-02', title: 'Late night', promises: ['I stay in bed.'], alwaysOk: 'Help is OK.', worth: 20, earnsFor: '2027-01-03', agreed: false, outcome: null, wordsAt: '' }],
}
const blocks = saved.days[0].blocks
const day = (over: unknown[] = blocks, extra = {}) => ({ when: 'today', blocks: over, tomorrow: 'Home', ...extra })

describe('applyTalk', () => {
  it('never saves a plan nobody has seen, even when the answer says to', () => {
    const got = applyTalk({ reply: 'Moved.', save: true, day: day(blocks.map((b) => (b.id === 'b' ? { ...b, start: '12:30' } : b))) }, NO_DRAFT, saved)!
    expect(got.draft.days['2027-01-02'].blocks[1].start).toBe('12:30')
    expect(got.save).toBe(false)
    expect(applyTalk({ reply: 'Ok.', save: true }, got.draft, saved)!.save).toBe(true)
  })
  it('never saves a deal nobody has seen', () => {
    expect(applyTalk({ reply: 'Ok', save: true, deal: { title: 'Out', promises: ['I stay close.'], always_ok: 'Help.', worth: 20, when: 'today', minutes_for: 'same_day' } }, NO_DRAFT, saved)).toMatchObject({ save: false, draft: { deal: { id: null, title: 'Out' } } })
  })
  it('saves how a part went at once when told to, and never takes minutes away', () => {
    const got = applyTalk({ reply: 'Marked.', save: true, day: day(blocks.map((b) => ({ ...b, minutes: b.id === 'b' ? 20 : 0 }))) }, NO_DRAFT, saved)!
    expect(got.save).toBe(true)
    expect(got.draft.days['2027-01-02'].marks).toEqual({ a: 20, b: 20 })
  })
  it('a yes with nothing waiting saves nothing', () => {
    expect(applyTalk({ reply: 'Ok', save: true }, NO_DRAFT, saved)!.save).toBe(false)
  })
  it('draws nothing for a day sent back unchanged', () => {
    expect(isEmpty(applyTalk({ reply: 'Same.', day: day() }, NO_DRAFT, saved)!.draft)).toBe(true)
  })
  it('keeps today while tomorrow is drawn too', () => {
    const one = applyTalk({ reply: '1', day: day([...blocks, { start: '15:00', what: 'Walk' }]) }, NO_DRAFT, saved)!
    const two = applyTalk({ reply: '2', day: { when: 'tomorrow', blocks: [{ start: '09:00', what: 'Skate' }], earns_for: 'today' } }, one.draft, saved)!
    expect(Object.keys(two.draft.days).sort()).toEqual(['2027-01-02', '2027-01-03'])
    expect(draftForModel(two.draft, '2027-01-02')).toMatchObject({ days: [{ when: 'today' }, { when: 'tomorrow', minutes_for: 'same_day' }] })
  })
  it('takes only what changed and keeps the rest', () => {
    const got = applyTalk({ reply: 'x', day: { when: 'today', blocks: [{ id: 'b', start: '12:30' }, { start: '15:00', what: 'Walk', earns: false }], remove: ['z'] } }, NO_DRAFT, saved)!.draft.days['2027-01-02']
    expect(got.blocks.map((b) => `${b.start} ${b.what} ${b.goal}`.trim())).toEqual(['09:00 Build', '12:30 Lunch I clear my place.', '15:00 Walk'])
    expect(got).toMatchObject({ tomorrow: 'Home', marks: { a: 20 } })
  })
  it('only closes deals it knows, and turns down an unusable answer', () => {
    expect(applyTalk({ reply: 'x', outcomes: [{ id: 'd1', outcome: 'did' }, { id: 'nope', outcome: 'did' }] }, NO_DRAFT, saved)!.draft.outcomes).toEqual({ d1: 'did' })
    expect(applyTalk({ reply: '' }, NO_DRAFT, saved)).toBeNull()
    expect(applyTalk({ reply: 'x', day: { when: 'today', blocks: [{ start: 'noon', what: 'Lunch' }] } }, NO_DRAFT, saved)).toBeNull()
  })
})

it('hands back only what did not save', async () => {
  const draft = { ...NO_DRAFT, outcomes: { d1: 'did' as const }, note: 'Ball first helped.' }
  const left = await saveTalk(draft, saved, { day: vi.fn(), deal: vi.fn(), outcome: async () => true, note: async () => { throw new Error('offline') } })
  expect(left).toEqual({ ...NO_DRAFT, note: 'Ball first helped.' })
})
it('adds to a note without repeating it', () => {
  expect(joinNote('Ball helped.', 'Lunch was loud.')).toBe('Ball helped. Lunch was loud.')
  expect(joinNote('Ball helped.', 'Ball helped.')).toBe('Ball helped.')
})
