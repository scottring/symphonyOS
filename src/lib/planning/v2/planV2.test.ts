import { describe, it, expect, beforeEach, vi } from 'vitest'
import { lineFate, lineDropUpdates, endedIn, closeOutCandidates, planV2Enabled } from './planV2'
import type { Task } from '@/types/task'
import { planPlacement } from '@/lib/placement/intentions'

const SEP = new Date(2026, 8, 1), OCT = new Date(2026, 9, 1), NOV = new Date(2026, 10, 1)
const task = (x: Partial<Task>): Task => ({ id: 't', title: 'T', completed: false, createdAt: new Date(), updatedAt: new Date(), ...x }) as Task
const c = (periodStart: Date, status: 'open' | 'done' | 'carried' | 'removed') => ({ level: 'month' as const, periodStart, status })

describe('lineFate', () => {
  it('reads each period off its own commitment', () => {
    const t = task({ bucket: 'month', commitments: [c(SEP, 'carried'), c(OCT, 'open')] })
    expect(lineFate(t, 'month', SEP, OCT)).toBe('carried')
    expect(lineFate(t, 'month', OCT, NOV)).toBe('open')
  })
  it('done wins over any commitment', () => {
    expect(lineFate(task({ completed: true, commitments: [c(SEP, 'open')] }), 'month', SEP, OCT)).toBe('done')
  })
  it('a removed commitment is dropped; someday is the bucket', () => {
    expect(lineFate(task({ commitments: [c(SEP, 'removed')] }), 'month', SEP, OCT)).toBe('dropped')
    expect(lineFate(task({ bucket: 'someday', commitments: [c(SEP, 'open')] }), 'month', SEP, OCT)).toBe('someday')
  })
  it('someday wins over the removed commitment its write leaves behind', () => {
    const parked = task({ bucket: 'someday', commitments: [c(SEP, 'removed')] })
    expect(lineFate(parked, 'month', SEP, OCT)).toBe('someday')
    expect(endedIn([parked], 'month', SEP, OCT)).toEqual([parked])
  })
  it('a legacy row with no records is open', () => {
    expect(lineFate(task({ bucket: 'month' }), 'month', SEP, OCT)).toBe('open')
  })
})

describe('endedIn / closeOutCandidates', () => {
  it('keeps the dropped record and asks only about open lines', () => {
    const open = task({ id: 'a', commitments: [c(SEP, 'open')] })
    const done = task({ id: 'b', completed: true, commitments: [c(SEP, 'open')] })
    const gone = task({ id: 'd', commitments: [c(SEP, 'removed')] })
    const carried = task({ id: 'e', commitments: [c(SEP, 'carried'), c(OCT, 'open')] })
    expect(endedIn([open, done, gone, carried], 'month', SEP, OCT).map((t) => t.id)).toEqual(['d'])
    expect(closeOutCandidates([open, done, carried], 'month', SEP, OCT).map((t) => t.id)).toEqual(['a'])
  })
})

describe('planV2Enabled', () => {
  beforeEach(() => { localStorage.clear(); vi.unstubAllEnvs() })
  it('is on by default and remembers ?plan=v1 / ?plan=v2', () => {
    expect(planV2Enabled('')).toBe(true)
    expect(planV2Enabled('?plan=v1')).toBe(false)
    expect(planV2Enabled('')).toBe(false)
    expect(planV2Enabled('?plan=v2')).toBe(true)
    expect(planV2Enabled('')).toBe(true)
  })
  it('a build with VITE_PLAN_V2=false turns it off', () => {
    vi.stubEnv('VITE_PLAN_V2', 'false')
    expect(planV2Enabled('')).toBe(false)
  })
})

describe('lineDropUpdates (a month line put down on its calendar)', () => {
  const WK = new Date(2026, 8, 27), DAY = new Date(2026, 8, 30)
  const wk = (periodStart: Date) => ({ level: 'week' as const, periodStart, status: 'open' as const })
  const ops = (t: Task, u: Partial<Task>) => planPlacement(t, u, { now: new Date(2026, 8, 28), userId: 'u' }).commitmentOps
    .map((o) => `${o.op} ${o.level} ${o.periodStart.getDate()}`)

  it('a week keeps the month and adds that week — even off a day', () => {
    const dated = task({ bucket: 'timed', scheduledFor: DAY, isAllDay: true, commitments: [c(SEP, 'open')] })
    const u = lineDropUpdates(dated, { kind: 'week', at: WK })
    expect('commitments' in u).toBe(false)
    expect(u).toMatchObject({ bucket: 'week', weekStart: WK, scheduledFor: undefined })
    expect(ops(dated, u)).toEqual(expect.arrayContaining(['ensure week 27']))
    expect(ops(dated, u)).not.toContain('remove month 1')
  })
  it('a day dates it and keeps the month', () => {
    const t = task({ bucket: 'month', commitments: [c(SEP, 'open')] })
    const u = lineDropUpdates(t, { kind: 'day', at: DAY })
    expect(u).toMatchObject({ scheduledFor: DAY, isAllDay: true, bucket: 'timed' })
    expect(ops(t, u)).not.toContain('remove month 1')
  })
  it('back on the list: the week and the day go, the month stays', () => {
    const t = task({ bucket: 'timed', scheduledFor: DAY, isAllDay: true, commitments: [c(SEP, 'open'), wk(WK)] })
    const u = lineDropUpdates(t, { kind: 'list' })
    expect(u.scheduledFor).toBeUndefined()
    expect(ops(t, u)).toContain('remove week 27')
    expect(ops(t, u)).not.toContain('remove month 1')
  })
})
