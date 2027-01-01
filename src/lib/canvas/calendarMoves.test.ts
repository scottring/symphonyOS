import { describe, expect, it, vi } from 'vitest'
import type { ApplyResult } from './applyChangeSet'
import { applyWithCalendar } from './calendarMoves'
import type { ChangeOp, ChangeSet } from './changeCard'

const start = new Date(2027, 0, 5, 14), end = new Date(2027, 0, 5, 14, 45), to = new Date(2027, 0, 5, 11), toEnd = new Date(2027, 0, 5, 11, 45)
const move: ChangeOp = { key: 'a', op: 'event_move', title: 'Tax call', eventId: 'g2', calendarId: 'cal', date: '2027-01-05', time: '11:00', seen: start.toISOString(), seenEnd: end.toISOString() }
const add: ChangeOp = { key: 'b', op: 'add', title: 'Guitar', date: '2027-01-05', time: '12:45' }
const set = (...ops: ChangeOp[]): ChangeSet => ({ key: 's', title: 'Day', ops })
const ok = (): ApplyResult => ({ ok: true, ids: ['t1'], undo: vi.fn(async () => true) })
const cal = (at: Date | undefined = start) => ({ update: vi.fn(async (e: unknown) => { void e }), cancel: vi.fn(async (e: unknown) => { void e }), restore: vi.fn(async (e: unknown) => { void e }), startOf: () => at })
const there = { eventId: 'g2', calendarId: 'cal', startTime: to, endTime: toEnd }
const back = { eventId: 'g2', calendarId: 'cal', startTime: start, endTime: end }

describe('applyWithCalendar', () => {
  it('leaves a draft with no appointments alone', async () => {
    const rest = vi.fn(async () => ok()), c = cal(), s = set(add)
    await applyWithCalendar(s, rest, c)
    expect(rest).toHaveBeenCalledWith(s)
    expect(c.update).not.toHaveBeenCalled()
  })
  it('moves the appointment, saves the rest, and Undo reverses both', async () => {
    const rows = ok(), rest = vi.fn(async (s: ChangeSet) => { void s; return rows }), c = cal()
    const r = await applyWithCalendar(set(move, add), rest, c)
    expect(c.update).toHaveBeenCalledWith(there)
    expect(rest.mock.calls[0][0].ops).toEqual([add])
    expect(r).toMatchObject({ ok: true, ids: ['g2', 't1'] })
    if (r.ok) expect(await r.undo()).toBe(true)
    expect(c.update).toHaveBeenLastCalledWith(back)
    expect(rows.ok && rows.undo).toHaveBeenCalled()
  })
  it('an appointment alone never opens an empty save', async () => {
    const rest = vi.fn(async () => ok())
    expect(await applyWithCalendar(set(move), rest, cal())).toMatchObject({ ok: true, ids: ['g2'] })
    expect(rest).not.toHaveBeenCalled()
  })
  it('refuses, writing nothing, when someone moved it since', async () => {
    const c = cal(new Date(2027, 0, 5, 16)), rest = vi.fn(async () => ok())
    expect(await applyWithCalendar(set(move, add), rest, c)).toEqual({ ok: false, reason: 'stale', title: 'Tax call' })
    expect(c.update).not.toHaveBeenCalled()
    expect(rest).not.toHaveBeenCalled()
  })
  it('puts the appointment back when the rest fails', async () => {
    const c = cal()
    const r = await applyWithCalendar(set(move, add), async () => ({ ok: false, reason: 'failed', reverted: true, kept: [] }), c)
    expect(c.update).toHaveBeenLastCalledWith(back)
    expect(r).toEqual({ ok: false, reason: 'failed', reverted: true, kept: [] })
  })
  it('says so when it could not be put back', async () => {
    const c = cal()
    c.update.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('offline'))
    const r = await applyWithCalendar(set(move, add), async () => ({ ok: false, reason: 'failed', reverted: true, kept: [] }), c)
    expect(r).toEqual({ ok: false, reason: 'failed', reverted: false, kept: ['g2'] })
  })
  it('a refused move saves nothing else', async () => {
    const c = cal(), rest = vi.fn(async () => ok())
    c.update.mockRejectedValueOnce(new Error('read only'))
    expect(await applyWithCalendar(set(move, add), rest, c)).toMatchObject({ ok: false, reason: 'failed', reverted: true })
    expect(rest).not.toHaveBeenCalled()
  })
  it('does not write a move that waits on an answer', async () => {
    const c = cal(), rest = vi.fn(async () => ok())
    await applyWithCalendar(set({ ...move, question: 'Sure?' }, add), rest, c)
    expect(c.update).not.toHaveBeenCalled()
  })
})

describe('taking an appointment off the calendar', () => {
  const off: ChangeOp = { key: 'c', op: 'event_cancel', title: 'Visit', eventId: 'g3', calendarId: 'cal', seen: start.toISOString() }
  const it3 = { eventId: 'g3', calendarId: 'cal' }
  it('comes off after the rest is saved, and Undo brings back both', async () => {
    const order: string[] = [], rows = ok(), c = cal()
    c.cancel.mockImplementation(async () => { order.push('off') })
    const r = await applyWithCalendar(set(off, add), async (s) => { order.push('rows'); expect(s.ops).toEqual([add]); return rows }, c)
    expect(order).toEqual(['rows', 'off'])
    expect(c.cancel).toHaveBeenCalledWith(it3)
    expect(r).toMatchObject({ ok: true, ids: ['t1', 'g3'] })
    if (r.ok) expect(await r.undo()).toBe(true)
    expect(c.restore).toHaveBeenCalledWith(it3)
    expect(rows.ok && rows.undo).toHaveBeenCalled()
  })
  it('alone, never opens an empty save', async () => {
    const rest = vi.fn(async () => ok())
    expect(await applyWithCalendar(set(off), rest, cal())).toMatchObject({ ok: true, ids: ['g3'] })
    expect(rest).not.toHaveBeenCalled()
  })
  it('stays when the rest fails, when it moved since, and when it waits on an answer', async () => {
    const c = cal()
    await applyWithCalendar(set(off, add), async () => ({ ok: false, reason: 'failed', reverted: true, kept: [] }), c)
    expect(await applyWithCalendar(set(off), async () => ok(), { ...c, startOf: () => to })).toMatchObject({ ok: false, reason: 'stale', title: 'Visit' })
    await applyWithCalendar(set({ ...off, question: 'The whole visit?' }, add), async () => ok(), c)
    expect(c.cancel).not.toHaveBeenCalled()
  })
  it('a refusal puts the rest back and says nothing was lost', async () => {
    const rows = ok(), c = cal()
    c.cancel.mockRejectedValueOnce(new Error('read only'))
    expect(await applyWithCalendar(set(off, add), async () => rows, c)).toEqual({ ok: false, reason: 'failed', reverted: true, kept: [] })
    expect(rows.ok && rows.undo).toHaveBeenCalled()
    expect(c.restore).not.toHaveBeenCalled()
  })
  it('a lost reply brings it back, and says so when it could not', async () => {
    const lost = Object.assign(new Error('no reply'), { name: 'FunctionsFetchError' })
    const c = cal()
    c.cancel.mockRejectedValue(lost)
    expect(await applyWithCalendar(set(off), async () => ok(), c)).toMatchObject({ reverted: true })
    expect(c.restore).toHaveBeenCalledWith(it3)
    c.restore.mockRejectedValue(lost)
    expect(await applyWithCalendar(set(off), async () => ok(), c)).toMatchObject({ reverted: false, kept: ['g3'] })
  })
})
