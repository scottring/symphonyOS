// The paired kitchen wall showed "No more plans" on a day with a family
// appointment: its own sign-in has no calendar account (2026-12-30).
import { describe, expect, it } from 'vitest'
import { displayCalendars, displayScope } from './displayScope.ts'
import type { NormalizedCalendar } from './types.ts'

type Row = Record<string, unknown>
function admin(tables: Record<string, Row[]>, fail?: string) {
  return {
    from: (table: string) => ({
      select: () => {
        let rows = tables[table] ?? []
        const error = fail === table ? { message: 'down' } : null
        const q = {
          eq: (c: string, v: unknown) => { rows = rows.filter((r) => r[c] === v); return q },
          is: (c: string, v: null) => { rows = rows.filter((r) => (r[c] ?? null) === v); return q },
          in: (c: string, v: string[]) => { rows = rows.filter((r) => v.includes(r[c] as string)); return q },
          maybeSingle: () => Promise.resolve({ data: error ? null : rows[0] ?? null, error }),
          then: (done: (a: { data: Row[] | null; error: unknown }) => unknown) => Promise.resolve({ data: error ? null : rows, error }).then(done),
        }
        return q
      },
    }),
  } as never
}
const caller = (data: unknown, error: unknown = null) => ({ rpc: () => Promise.resolve({ data, error }) })
const members = [
  { household_id: 'h1', user_id: 'mom', role: 'owner', status: 'active' },
  { household_id: 'h1', user_id: 'dad', role: 'member', status: 'active' },
  { household_id: 'h1', user_id: 'left', role: 'member', status: 'removed' },
  { household_id: 'h1', user_id: 'wall', role: 'display', status: 'active' },
  { household_id: 'h2', user_id: 'stranger', role: 'owner', status: 'active' },
]
const wall = { user_id: 'wall', household_id: 'h1', family_member_id: null, revoked_at: null }
const cal = (id: string) => ({ id }) as NormalizedCalendar

describe('displayScope', () => {
  it('reads through its own household’s active adults, for the family calendars', async () => {
    const s = await displayScope(caller(['family']), admin({ household_displays: [wall], household_members: members }), 'wall')
    expect(s?.userIds).toEqual(['mom', 'dad'])
    expect([...s!.calendarIds]).toEqual(['family'])
  })
  it('gives nothing to a revoked wall, a kid’s tablet or an unpaired sign-in', async () => {
    for (const d of [[{ ...wall, revoked_at: '2026-12-30' }], [{ ...wall, family_member_id: 'kid' }], []]) {
      expect(await displayScope(caller(['family']), admin({ household_displays: d, household_members: members }), 'wall')).toBeNull()
    }
  })
  it('throws when a lookup fails instead of looking like an empty day', async () => {
    const tables = { household_displays: [wall], household_members: members }
    await expect(displayScope(caller(null, { message: 'down' }), admin(tables), 'wall')).rejects.toThrow()
    await expect(displayScope(caller(['family']), admin(tables, 'household_members'), 'wall')).rejects.toThrow()
    await expect(displayScope(caller(['family']), admin(tables, 'household_displays'), 'wall')).rejects.toThrow()
  })
})

describe('displayCalendars', () => {
  const scope = { userIds: ['mom'], calendarIds: new Set(['family']) }
  it('never lets a work or personal calendar through', () => {
    expect(displayCalendars(scope, { calendars: [cal('work'), cal('family'), cal('personal')], errors: [] })).toEqual({ calendars: [cal('family')], incomplete: false })
    expect(displayCalendars({ ...scope, calendarIds: new Set() }, { calendars: [cal('work')], errors: [] }).calendars).toEqual([])
  })
  it('says so when a failed account leaves a family calendar unread', () => {
    expect(displayCalendars(scope, { calendars: [], errors: ['revoked'] }).incomplete).toBe(true)
    expect(displayCalendars(scope, { calendars: [cal('family')], errors: ['revoked'] }).incomplete).toBe(false)
  })
})
