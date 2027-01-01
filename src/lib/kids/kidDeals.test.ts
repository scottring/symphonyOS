import { describe, expect, it, vi } from 'vitest'
import { minutesFor, type KidDay } from './kidDay'
import { again, dealCredits, dealFromTalk, dealMinutes, dealProblem, blankDeal, historyOf, isOverdue, patternsOf, readDeals, reusable, tabletDeals, type KidDeal } from './kidDeals'
import { agreeKidDeal, saveKidNote } from './useKidDeals'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
const TODAY = '2027-01-02'
const deal = (over: Partial<KidDeal> = {}): KidDeal => ({ id: 'd', day: '2027-01-01', title: 'Up late', promises: ['I stay in bed.'], alwaysOk: 'I can get help.', worth: 20, earnsFor: TODAY, agreed: true, outcome: 'did', wordsAt: 'w', ...over })
const plan = (day: string, marks: KidDay['marks']): KidDay => ({ day, earnsFor: day, tomorrow: '', marks, blocks: ['Reading', 'Tidy up'].map((what, i) => ({ id: 'ab'[i], start: `1${i}:00`, what, goal: '', earns: true })) })

describe('deals', () => {
  it('pay in full, half with help, or nothing, within the two hours', () => {
    expect((['did', 'help', 'not', null] as const).map((o) => dealMinutes(deal({ worth: 40 }), o))).toEqual([40, 20, 0, 0])
    expect(minutesFor(TODAY, [plan(TODAY, { a: 20, b: 10 })], dealCredits([deal(), deal({ outcome: null }), deal({ earnsFor: '2027-01-03' })]))).toBe(50)
    expect(minutesFor(TODAY, [], dealCredits([deal({ worth: 60 }), deal({ worth: 60 }), deal()]))).toBe(120)
  })
  it('on the tablet: from yesterday through tomorrow, and never one that wasn’t kept', () => {
    const all = [deal({ id: 'kept' }), deal({ id: 'not', outcome: 'not' }), deal({ id: 'old', day: '2026-12-31' }), deal({ id: 'next', day: '2027-01-03', outcome: null })]
    expect(tabletDeals(all, TODAY).map((d) => d.id)).toEqual(['kept', 'next'])
  })
  it('asks about an earlier one nobody closed', () => {
    expect([deal({ outcome: null }), deal(), deal({ outcome: null, day: TODAY })].map((d) => isOverdue(d, TODAY))).toEqual([true, false, false])
  })
  it('offers each earlier deal again once, unagreed and for today', () => {
    expect(reusable([deal({ id: '1', day: '2026-12-01' }), deal({ id: '2' }), deal({ id: '3', title: 'up late', day: '2026-12-20' }), deal({ id: '4', title: 'Out', outcome: null })]).map((d) => d.id)).toEqual(['2'])
    expect(again(deal(), TODAY)).toMatchObject({ id: null, day: TODAY, earnsFor: '2027-01-03', title: 'Up late' })
  })
  it('takes what Symphony drew only when it is a whole deal, and keeps which deal it is', () => {
    const raw = { reply: 'Done.', title: 'Late', promises: [' I read. ', ''], always_ok: 'Ask', worth: 35, when: 'today', minutes_for: 'day_after' }
    expect(dealFromTalk(raw, { ...blankDeal(TODAY), id: 'd', worth: 40 }, TODAY)?.draft).toEqual({ id: 'd', day: TODAY, title: 'Late', promises: ['I read.'], alwaysOk: 'Ask', worth: 40, earnsFor: '2027-01-03' })
    for (const bad of [null, { ...raw, promises: [] }, { ...raw, title: ' ' }, { ...raw, reply: '' }]) expect(dealFromTalk(bad, null, TODAY)).toBeNull()
    expect(dealProblem(blankDeal(TODAY))).toMatch(/name/)
  })
  it('reads rows defensively', () => {
    const row = { id: 'x', day: TODAY, title: 'T', promises: ['a', 3], always_ok: null, worth: 40, earns_for: TODAY, agreed_at: null, outcome: 'great', words_at: 'w' }
    expect(readDeals([row, null, { id: 1 }])).toEqual([{ id: 'x', day: TODAY, title: 'T', promises: ['a'], alwaysOk: '', worth: 40, earnsFor: TODAY, agreed: false, outcome: null, wordsAt: 'w' }])
  })
})

describe('history', () => {
  it('lists days with something to remember, newest first', () => {
    const h = historyOf([plan('2026-12-30', { a: 20, b: 0 }), plan('2026-12-29', {})], [deal(), deal({ outcome: null, day: TODAY })], { '2026-12-28': 'Ball helped' }, TODAY)
    expect(h.map((d) => d.day)).toEqual(['2027-01-01', '2026-12-30', '2026-12-28'])
    expect(h[1].hours).toEqual({ own: 1, reminded: 0, hard: 1, minutes: 20 })
  })
  it('says nothing about a pattern until the third time', () => {
    const days = ['2026-12-28', '2026-12-29', '2026-12-30'].map((d) => plan(d, { a: 20, b: 0 }))
    expect(patternsOf(days.slice(1), [])).toEqual({ well: [], hard: [] })
    expect(patternsOf(days, [deal()])).toEqual({ well: ['Reading'], hard: ['Tidy up'] })
  })
})

describe('saving', () => {
  it('agrees to the words on screen, and only says so when the server did', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: false, error: null }).mockResolvedValueOnce({ data: null, error: { message: 'no' } })
    const db = { rpc } as never
    expect([await agreeKidDeal(deal(), db), await agreeKidDeal(deal(), db), await agreeKidDeal(deal(), db)]).toEqual([true, false, false])
    expect(rpc).toHaveBeenCalledWith('agree_kid_deal', { p_id: 'd', p_words_at: 'w' })
  })
  it('an emptied note is removed', async () => {
    const end = vi.fn().mockResolvedValue({ error: null })
    const del = vi.fn(() => ({ eq: () => ({ eq: end }) })), upsert = vi.fn().mockResolvedValue({ error: null })
    const db = { from: () => ({ delete: del, upsert }) } as never
    expect(await saveKidNote('m', 'o', TODAY, '  ', db)).toBe(true)
    expect(del).toHaveBeenCalled(); expect(upsert).not.toHaveBeenCalled()
  })
})
