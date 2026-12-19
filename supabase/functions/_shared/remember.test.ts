import { describe, expect, it } from 'vitest'
import {
  addLine, HOUSEHOLD_TITLE, readHousehold, readKnownFor, remember, rememberHousehold, REMEMBER_TITLE,
} from './remember.ts'

type Row = { id: string; title: string; scope: string; user_id: string; content: string; created_at: string }

// A tiny fake Db: filters by eq, orders by a column, supports select/insert/update.
function fakeDb(rows: Row[], denyUpdates = false) {
  const inserted: Record<string, unknown>[] = []
  const updated: { id: string; patch: Record<string, unknown> }[] = []
  const db = {
    from: (_t: string) => {
      const filters: [string, unknown][] = []
      let order: { col: string; asc: boolean } | null = null
      let max = Infinity
      const run = () => {
        let out = rows.filter((r) => filters.every(([k, v]) => (r as Record<string, unknown>)[k] === v))
        if (order) {
          const o = order
          out = [...out].sort((a, b) => {
            const x = (a as Record<string, unknown>)[o.col] as string, y = (b as Record<string, unknown>)[o.col] as string
            return o.asc ? x.localeCompare(y) : y.localeCompare(x)
          })
        }
        return out.slice(0, max)
      }
      // deno-lint-ignore no-explicit-any
      const q: any = {
        select: () => q,
        eq: (k: string, v: unknown) => { filters.push([k, v]); return q },
        order: (col: string, o?: { ascending?: boolean }) => { order = { col, asc: o?.ascending !== false }; return q },
        limit: (n: number) => { max = n; return q },
        maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
        then: (res: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(res),
        insert: (row: Record<string, unknown>) => { inserted.push(row); return Promise.resolve({ error: null }) },
        update: (patch: Record<string, unknown>) => ({
          eq: (_k: string, id: string) => {
            const hit = rows.some((r) => r.id === id) && !denyUpdates
            if (hit) updated.push({ id, patch })
            return { select: () => Promise.resolve({ data: hit ? [{ id }] : [], error: null }) }
          },
        }),
      }
      return q
    },
  }
  return { db, inserted, updated }
}

const note = (o: Partial<Row>): Row => ({
  id: 'n1', title: HOUSEHOLD_TITLE, scope: 'compound', user_id: 'u1', content: '', created_at: '2026-01-01', ...o,
})

describe('What Symphony knows', () => {
  it('adds a fact as a line, once', () => {
    expect(addLine('', 'Gary is family')).toBe('- Gary is family')
    expect(addLine('- Gary is family', 'trips go in Travel')).toBe('- Gary is family\n- trips go in Travel')
    expect(addLine('- Gary is family\n', 'gary is family')).toBe('- Gary is family')
  })
})

describe('What our household knows', () => {
  it('inserts a compound note when there is none', async () => {
    const { db, inserted } = fakeDb([])
    const r = await rememberHousehold(db, 'u1', 'The dog needs a sitter')
    expect(r).toEqual({ ok: true, known: '- The dog needs a sitter' })
    expect(inserted[0]).toMatchObject({ title: HOUSEHOLD_TITLE, scope: 'compound', user_id: 'u1', type: 'general', source: 'assistant' })
  })

  it('appends to the oldest household note', async () => {
    const { db, updated, inserted } = fakeDb([
      note({ id: 'new', content: '- newer', created_at: '2026-03-01' }),
      note({ id: 'old', content: '- Liam has swim on Tuesdays', created_at: '2026-01-01' }),
    ])
    const r = await rememberHousehold(db, 'u2', 'Mia is allergic to nuts')
    expect(inserted).toHaveLength(0)
    expect(updated[0].id).toBe('old')
    expect(r).toEqual({ ok: true, known: '- Liam has swim on Tuesdays\n- Mia is allergic to nuts' })
  })

  it('keeps the same fact once', async () => {
    const { db, updated } = fakeDb([note({ content: '- The dog needs a sitter' })])
    const r = await rememberHousehold(db, 'u1', 'the dog needs a sitter')
    expect(r).toEqual({ ok: true, known: '- The dog needs a sitter' })
    expect(updated[0].patch.content).toBe('- The dog needs a sitter')
  })

  it('reports a failure when the update changed no rows (refused by RLS)', async () => {
    const { db } = fakeDb([note({ content: '- x' })], true)
    const r = await rememberHousehold(db, 'u1', 'The dog needs a sitter')
    expect(r.ok).toBe(false)
  })

  it('reports a failure when the personal note update changed no rows', async () => {
    const mine = note({ id: 'p', title: REMEMBER_TITLE, scope: 'individual', content: '- x' })
    expect((await remember(fakeDb([mine], true).db, 'u1', 'Gary is family')).ok).toBe(false)
    expect((await remember(fakeDb([mine]).db, 'u1', 'Gary is family')).ok).toBe(true)
  })

  it('rejects an empty fact', async () => {
    const { db } = fakeDb([])
    expect((await rememberHousehold(db, 'u1', '  - ')).ok).toBe(false)
  })

  it('merges two members notes without duplicates, ignoring other notes', async () => {
    const { db } = fakeDb([
      note({ id: 'a', content: '- Shared fact\n- From one', created_at: '2026-01-01' }),
      note({ id: 'b', content: '- shared fact\n- From two', created_at: '2026-02-01', user_id: 'u2' }),
      note({ id: 'c', content: '- private', scope: 'individual' }),
    ])
    expect(await readHousehold(db)).toBe('- Shared fact\n- From one\n- From two')
  })

  it('labels both layers and leaves out an empty one', async () => {
    const mine = note({ id: 'p', title: REMEMBER_TITLE, scope: 'individual', content: '- Trips go in Travel' })
    const both = fakeDb([note({ content: '- Liam has swim' }), mine])
    expect(await readKnownFor(both.db, 'u1')).toBe('Household:\n- Liam has swim\nYou:\n- Trips go in Travel')
    const onlyMine = fakeDb([mine])
    expect(await readKnownFor(onlyMine.db, 'u1')).toBe('You:\n- Trips go in Travel')
    const onlyHouse = fakeDb([note({ content: '- Liam has swim' })])
    expect(await readKnownFor(onlyHouse.db, 'u1')).toBe('Household:\n- Liam has swim')
    expect(await readKnownFor(fakeDb([]).db, 'u1')).toBe('')
  })
})
