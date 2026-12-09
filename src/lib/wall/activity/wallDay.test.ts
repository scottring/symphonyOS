import { describe, expect, it } from 'vitest'
import type { FamilyMember } from '@/types/family'
import type { TimelineItem } from '@/types/timeline'
import { wallYesterdayRows, type WallTodayRow } from '@/lib/wall/wallMomentsModel'
import { DINNER_ROW, wallDayRows } from './wallDay'

const at = (h: number, m = 0) => new Date(2026, 11, 7, h, m)
const iris = { id: 'i', name: 'Iris Kaufman' } as FamilyMember
const row = (title: string, h: number, over: Partial<WallTodayRow> = {}): WallTodayRow =>
  ({ id: title, kind: 'event', time: '', end: null, title, sub: null, owners: [], past: false, now: false, startsAt: at(h).getTime(), endsAt: at(h + 1).getTime(), ...over })
const opts = { now: at(12), members: [iris], dinnerMin: 18 * 60 }

describe('wallDayRows', () => {
  it('puts dinner in the day at its time, or the usual one, and marks an evening out', () => {
    const [a, d, b] = wallDayRows([row('Swim', 16), row('Book club', 20)], { ...opts, dinner: { title: 'Out for Iris’s birthday', at: at(18, 30).getTime() } })
    expect([a.title, b.title]).toEqual(['Swim', 'Book club'])
    expect(d).toMatchObject({ id: DINNER_ROW, time: '6:30p', special: true, past: false })
    expect(wallDayRows([], { ...opts, dinner: { title: 'Chili' } })[0]).toMatchObject({ time: '6p', special: false, sub: 'Dinner' })
  })

  it('says dinner once when the meal calendar has it too, and keeps the cooking', () => {
    const rows = wallDayRows([row('Dinner: Chili', 18), row('Prep dinner', 17, { kind: 'task' })], { ...opts, dinner: { title: 'Chili', at: at(18).getTime() } })
    expect(rows.map((r) => r.title)).toEqual(['Prep dinner', 'Chili'])
  })

  it('with no meal planned, a dinner on the calendar is the dinner', () => {
    const rows = wallDayRows([row('Swim', 16), row('Dinner at Grandma’s', 18)], opts)
    expect(rows.map((r) => !!r.dinner)).toEqual([false, true])
  })

  it('a flight is the person it carries; in the air, the landing', () => {
    const f = row('Flight to Baltimore (WN 1717)', 11, { owners: ['i'], sub: 'Boston BOS', endsAt: at(12, 55).getTime() })
    expect(wallDayRows([f], { ...opts, now: at(9) })[0]).toMatchObject({ title: 'Iris flies to Baltimore', sub: 'WN 1717 · from Boston BOS' })
    expect(wallDayRows([f], opts)[0]).toMatchObject({ title: 'Iris lands in Baltimore', time: '12:55p', startsAt: at(12, 55).getTime() })
  })
})

describe('wallYesterdayRows', () => {
  it('keeps only yesterday’s own unfinished tasks', () => {
    const t = (title: string, d: number, over = {}) => ({ id: title, type: 'task', title, startTime: new Date(2026, 11, d, 8), completed: false, ...over }) as unknown as TimelineItem
    const rows = wallYesterdayRows([t('Trader Joe’s', 6), t('Older', 5), t('Step', 6, { isSubtask: true })], [iris], at(9))
    expect(rows.map((r) => r.title)).toEqual(['Trader Joe’s'])
  })

  it('drops yesterday’s meal: it’s over with its day (2026-12-09)', () => {
    const t = (title: string) => ({ id: title, type: 'task', title, startTime: new Date(2026, 11, 6, 18), completed: false }) as unknown as TimelineItem
    const rows = wallYesterdayRows([t('Make dinner: butternut squash soup + grilled cheese'), t('Cook dinner'), t('Dinner party RSVP')], [iris], at(9))
    expect(rows.map((r) => r.title)).toEqual(['Dinner party RSVP'])
  })
})
