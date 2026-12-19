import { describe, expect, it } from 'vitest'
import { fixScopes } from './handler.ts'
import { loadTripContext, MEMORY_HOUSEHOLD, MEMORY_PERSONAL, scopeIndex, taskTargets } from './context.ts'

type Rows = Record<string, Record<string, unknown>[]>

// "title.ilike.%pack%,title.ilike.%kit%" → does the row match any of them.
function orFilter(expr: string): (r: Record<string, unknown>) => boolean {
  const parts = expr.split(',').map((p) => p.match(/^(\w+)\.ilike\.%(.*)%$/)).filter(Boolean) as RegExpMatchArray[]
  return (r) => parts.some(([, col, needle]) => String(r[col] ?? '').toLowerCase().includes(needle.toLowerCase()))
}

// A tiny fake Db: eq / in / gte / lt / or filters, order, limit, maybeSingle, thenable.
function fakeDb(tables: Rows) {
  return {
    from: (t: string) => {
      const filters: ((r: Record<string, unknown>) => boolean)[] = []
      let ord: { col: string; asc: boolean } | null = null
      let lim: number | null = null
      const run = () => {
        let out = (tables[t] ?? []).filter((r) => filters.every((f) => f(r)))
        if (ord) { const o = ord; out = [...out].sort((a, b) => (o.asc ? 1 : -1) * String(a[o.col]).localeCompare(String(b[o.col]))) }
        return lim === null ? out : out.slice(0, lim)
      }
      // deno-lint-ignore no-explicit-any
      const q: any = {
        select: () => q,
        eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q },
        in: (k: string, v: unknown[]) => { filters.push((r) => v.includes(r[k])); return q },
        gte: (k: string, v: string) => { filters.push((r) => String(r[k]) >= v); return q },
        lt: (k: string, v: string) => { filters.push((r) => String(r[k]) < v); return q },
        or: (expr: string) => { filters.push(orFilter(expr)); return q },
        order: (col: string, o?: { ascending?: boolean }) => { ord = { col, asc: o?.ascending !== false }; return q },
        limit: (n: number) => { lim = n; return q },
        maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
        then: (res: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(res),
      }
      return q
    },
  }
}

// The fixture household uses the app's default zone: in February local time is UTC-5. An all-day
// trip is stored at local midnight (05:00Z).
const tables = (): Rows => ({
  households: [{ timezone: 'America/New_York' }],
  tasks: [
    { id: 't1', title: 'Family trip', scheduled_for: '2027-02-11T05:00:00Z', is_all_day: true, ends_on: '2027-02-14', location: 'The city', scope: 'compound', completed: false },
    { id: 'c2', title: 'Train home', scheduled_for: '2027-02-14T20:00:00Z', parent_task_id: 't1', scope: 'compound', completed: false },
    { id: 'c1', title: 'Train there', scheduled_for: '2027-02-11T14:00:00Z', parent_task_id: 't1', scope: 'compound', completed: false },
    { id: 'o1', title: 'Pick up the parcel', scheduled_for: '2027-02-13T15:00:00Z', scope: 'individual', completed: false },
    // 22:30 local on the last day (03:30Z the day after): inside the trip.
    { id: 'late', title: 'Late call', scheduled_for: '2027-02-15T03:30:00Z', scope: 'compound', completed: false },
    // 22:00 local the evening before (03:00Z on the first day): outside it.
    { id: 'eve', title: 'Evening before', scheduled_for: '2027-02-11T03:00:00Z', scope: 'compound', completed: false },
    { id: 'o2', title: 'Later thing', scheduled_for: '2027-03-10T10:00:00Z', scope: 'compound', completed: false },
    { id: 'old', title: 'Short trip', scheduled_for: '2026-12-10T05:00:00Z', ends_on: '2026-12-18', scope: 'compound', completed: false },
    { id: 'u', title: 'Someday', scheduled_for: null, scope: 'compound', completed: false },
  ],
  routines: [
    { id: 'r1', name: 'Liam reads', recurrence_pattern: { type: 'weekly', days: ['thu'] }, scope: 'compound', visibility: 'active' },
    { id: 'r2', name: 'Mia swim', recurrence_pattern: { type: 'weekly', days: ['mon'] }, scope: 'compound', visibility: 'active' },
  ],
  school_feed_messages: [{ id: 's1', source_label: 'Class', sent_at: '2026-12-17T10:00:00Z', sender: 'Teacher', text: 'No school on the Thursday' }],
  lists: [
    // A hundred and more other lists come first: the title filter has to run in the query.
    ...Array.from({ length: 120 }, (_, i) => ({ id: `g${i}`, title: `Groceries ${i}`, visibility: 'family' })),
    { id: 'k1', title: 'Kitchen jobs', visibility: 'family' },
    { id: 'l1', title: 'Packing list', visibility: 'self' },
    { id: 'l3', title: 'Ski kit', visibility: 'family' },
  ],
  list_items: [{ list_id: 'l1', text: 'Toothbrush' }, { list_id: 'g0', text: 'Milk' }, { list_id: 'l3', text: 'Goggles' }, { list_id: 'k1', text: 'Wipe the table' }],
  notes: [
    { id: 'n1', title: 'What our household knows', scope: 'compound', content: '- We never eat before 7', created_at: '2026-01-01' },
    { id: 'n2', title: 'What Symphony knows', user_id: 'u1', content: '- I like window seats', updated_at: '2026-01-01' },
  ],
})

describe('loadTripContext', () => {
  it('returns legs in time order and leaves the trip\'s own children out of sameDays', async () => {
    const ctx = await loadTripContext(fakeDb(tables()), 'u1', 't1', '2026-12-19')
    expect(ctx!.legs.map((l) => l.id)).toEqual(['c1', 'c2'])
    expect(ctx!.trip).toMatchObject({ first: '2027-02-11', last: '2027-02-14', scope: 'compound' })
    expect(ctx!.routines.map((r) => r.id)).toEqual(['r1'])
    expect(ctx!.school[0].scope).toBe('compound')
  })

  it('reads the household time zone, gives times as local time with the offset, and compares days there', async () => {
    const ctx = await loadTripContext(fakeDb(tables()), 'u1', 't1', '2026-12-19')
    expect(ctx!.tz).toBe('America/New_York')
    expect(ctx!.legs[0].date).toBe('2027-02-11T09:00-05:00')
    expect(ctx!.legs[1].date).toBe('2027-02-14T15:00-05:00')
    // The late call is on the trip's last local day; the evening before is not on the trip.
    expect(ctx!.sameDays.map((i) => i.id)).toEqual(['o1', 'late'])
    expect(ctx!.sameDays.find((i) => i.id === 'late')!.date).toBe('2027-02-14T22:30-05:00')
    expect(ctx!.school[0].date).toBe('2026-12-17')
  })

  it('falls back to the app zone when the household has none or an unknown one', async () => {
    const t = tables()
    t.households = [{ timezone: 'Mars/Olympus' }]
    expect((await loadTripContext(fakeDb(t), 'u1', 't1', '2026-12-19'))!.tz).toBe('America/New_York')
    const u = tables()
    u.households = [{ timezone: 'Europe/London' }]
    const ctx = await loadTripContext(fakeDb(u), 'u1', 't1', '2026-12-19')
    expect(ctx!.tz).toBe('Europe/London')
    expect(ctx!.legs[0].date).toBe('2027-02-11T14:00+00:00')
  })

  it('finds past packing lists by title in the query, and not lists that merely contain "kit"', async () => {
    const ctx = await loadTripContext(fakeDb(tables()), 'u1', 't1', '2026-12-19')
    expect(ctx!.pastLists).toEqual([
      { id: 'l1', title: 'Packing list', scope: 'individual', items: ['Toothbrush'] },
      { id: 'l3', title: 'Ski kit', scope: 'compound', items: ['Goggles'] },
    ])
  })

  it('keeps household and personal memory apart, each with its own pseudo-id and scope', async () => {
    const ctx = await loadTripContext(fakeDb(tables()), 'u1', 't1', '2026-12-19')
    expect(ctx!.known).toEqual({ household: '- We never eat before 7', personal: '- I like window seats' })
    const idx = scopeIndex(ctx!)
    expect(idx.get(MEMORY_HOUSEHOLD)).toBe('compound')
    expect(idx.get(MEMORY_PERSONAL)).toBe('individual')
  })

  it('maps every id to its real scope', async () => {
    const ctx = await loadTripContext(fakeDb(tables()), 'u1', 't1', '2026-12-19')
    const idx = scopeIndex(ctx!)
    expect(idx.get('o1')).toBe('individual')
    expect(idx.get('c1')).toBe('compound')
    expect(idx.get('l1')).toBe('individual')
    expect(idx.get('s1')).toBe('compound')
  })

  it('stores an item citing a private earlier suggestion as individual', async () => {
    const ctx = await loadTripContext(fakeDb(tables()), 'u1', 't1', '2026-12-19')
    const before = [{ key: 'hotel', scope: 'individual' }, { key: 'museum', scope: 'compound' }]
    const idx = scopeIndex(ctx!, before)
    expect(idx.get('suggestion:hotel')).toBe('individual')
    expect(idx.get('suggestion:museum')).toBe('compound')
    const item = (id: string) => ({ key: 'k', part: 'p', kind: 'idea', sources: [{ id, table: 'notes', label: 'x' }] }) as never
    // deno-lint-ignore no-explicit-any
    const scopeOf = (id: string) => (fixScopes([item(id)], idx, new Set()) as any)[0].sources[0].scope
    expect(scopeOf('suggestion:hotel')).toBe('individual')
    expect(scopeOf('suggestion:museum')).toBe('compound')
  })

  it('lists only the trip, its legs and same-day tasks as things a move may target', async () => {
    const ctx = await loadTripContext(fakeDb(tables()), 'u1', 't1', '2026-12-19')
    expect([...taskTargets(ctx!)].sort()).toEqual(['c1', 'c2', 'late', 'o1', 't1'])
  })

  it('returns null with no date, a missing task, or a trip that is over', async () => {
    expect(await loadTripContext(fakeDb(tables()), 'u1', 'u', '2026-12-19')).toBeNull()
    expect(await loadTripContext(fakeDb(tables()), 'u1', 'nope', '2026-12-19')).toBeNull()
    expect(await loadTripContext(fakeDb(tables()), 'u1', 'old', '2026-12-19')).toBeNull()
  })
})
