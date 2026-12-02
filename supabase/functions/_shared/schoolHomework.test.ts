import { describe, expect, it } from 'vitest'
import { loadHomeworkContext } from './schoolHomework.ts'

type Call = [string, ...unknown[]]
/** Canned rows per table; every chain is recorded. */
function fakeDb(rows: Record<string, unknown>) {
  const chains: { table: string; calls: Call[] }[] = []
  const from = (table: string) => {
    const chain = { table, calls: [] as Call[] }
    chains.push(chain)
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'in', 'or', 'order', 'limit']) {
      q[m] = (...args: unknown[]) => { chain.calls.push([m, ...args]); return q }
    }
    const data = rows[table]
    q.single = async () => ({ data: Array.isArray(data) ? data[0] : data, error: null })
    q.then = (resolve: (v: unknown) => void) => resolve({ data: data ?? [], error: null })
    return q
  }
  return { db: { from }, chains }
}

const household = [{ household_id: 'h-1', user_id: 'u-1' }, { household_id: 'h-1', user_id: 'u-2' }]
const roster = [
  { id: 'f-scott', name: 'Scott', role_label: 'parent', is_full_user: true },
  { id: 'f-kaleb', name: 'Kaleb', role_label: 'child', is_full_user: false },
  { id: 'f-kaleb-2', name: 'kaleb ', role_label: 'child', is_full_user: false },
  { id: 'f-ella', name: 'Ella', role_label: null, is_full_user: false },
]
const NOW = new Date('2026-12-03T02:30:00Z')

describe('loadHomeworkContext', () => {
  it('loads the roster with children marked and duplicate names dropped', async () => {
    const { db } = fakeDb({ household_members: household, households: { timezone: 'America/New_York' }, family_members: roster, tasks: [] })
    const ctx = await loadHomeworkContext(db, 'u-1', NOW)
    expect(ctx!.members).toEqual([
      { id: 'f-scott', name: 'Scott', isChild: false },
      { id: 'f-kaleb', name: 'Kaleb', isChild: true },
      { id: 'f-ella', name: 'Ella', isChild: true },
    ])
    expect(ctx!.householdId).toBe('h-1')
    expect(ctx!.userIds).toEqual(['u-1', 'u-2'])
  })

  it('reads papers finished in the last 30 days but not older ones', async () => {
    const { db, chains } = fakeDb({ household_members: household, households: { timezone: 'America/New_York' }, family_members: roster, tasks: [] })
    await loadHomeworkContext(db, 'u-1', NOW)
    const or = chains.find((c) => c.table === 'tasks')!.calls.find((c) => c[0] === 'or')![1] as string
    const since = new Date(NOW.getTime() - 30 * 86_400_000).toISOString()
    expect(or).toBe(`completed.eq.false,completed_at.gte.${since},dismissed_at.gte.${since}`)
  })

  it('returns null when the user has no active household', async () => {
    const { db } = fakeDb({ household_members: [] })
    expect(await loadHomeworkContext(db, 'u-1', NOW)).toBeNull()
  })

  it("today is the household's day, not UTC", async () => {
    const { db } = fakeDb({ household_members: household, households: { timezone: 'America/New_York' }, family_members: roster, tasks: [] })
    const ctx = await loadHomeworkContext(db, 'u-1', NOW)
    expect(ctx!.today).toEqual({ ymd: '2026-12-02', weekday: 'Wednesday' })
    expect(ctx!.timezone).toBe('America/New_York')
  })
})
