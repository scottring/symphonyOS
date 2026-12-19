import { describe, expect, it } from 'vitest'
import { HOUSEHOLD_TITLE, REMEMBER_TITLE } from '../_shared/remember.ts'
import { applyTalkTool, TALK_TOOLS, talkSystem, type TalkCtx } from './talk.ts'
import { fakeDb, type Tables } from './testkit.ts'
import type { TripContext } from './context.ts'

const ME = 'user-me'
const shared: TalkCtx = { userId: ME, taskId: 'trip', tripScope: 'compound' }
const priv: TalkCtx = { userId: ME, taskId: 'trip', tripScope: 'individual' }

const tables = (): Tables => ({
  tasks: [{ id: 'trip', user_id: ME, title: 'Family trip', location: null, scope: 'compound' }],
  notes: [],
  plan_suggestions: [
    { id: 's-open', user_id: 'user-other', task_id: 'trip', scope: 'compound', key: 'eat:pizza', part: 'eat', kind: 'idea', status: 'open', payload: { title: 'Pizza', why: 'Liam loves it', sources: [{ id: 'x', table: 'tasks', label: 'x' }] }, run_id: 'r0' },
    { id: 's-kept', user_id: ME, task_id: 'trip', scope: 'compound', key: 'todo:museum', part: 'todo', kind: 'idea', status: 'kept', payload: { title: 'Museum', why: 'y', sources: [] }, run_id: 'r0' },
    { id: 's-pack', user_id: ME, task_id: 'trip', scope: 'compound', key: 'pack', part: 'packing', kind: 'checklist', status: 'open', payload: { title: 'Pack', sources: [], groups: [{ name: 'Clothes', items: [{ text: 'Coats' }, { text: 'Hats' }] }] }, run_id: 'r0' },
  ],
})

/** The same store, but every update matches no row (as when RLS or a status change hides it). */
function updatesMissEverything(s: ReturnType<typeof fakeDb>) {
  return {
    from: (t: string) => {
      const q = s.db.from(t)
      const update = q.update
      q.update = (v: unknown) => { update(v); q.eq('id', '__no_such_row__'); return q }
      return q
    },
  }
}

describe('applyTalkTool', () => {
  it('reports no change when an update reaches no row', async () => {
    const s = fakeDb(tables())
    const db = updatesMissEverything(s)
    for (const [name, input] of [
      ['rewrite_suggestion', { key: 'eat:pizza', title: 'Other pizza' }],
      ['drop_suggestion', { key: 'eat:pizza', reason: 'No' }],
      ['add_checklist_item', { key: 'pack', group: 'Clothes', text: 'Gloves' }],
      ['set_hotel', { text: 'The Station Hotel' }],
    ] as const) {
      const out = await applyTalkTool(db, shared, name, input)
      expect(out.changed, name).toBe(false)
    }
    expect(s.tables.plan_suggestions.find((r) => r.id === 's-open')!.status).toBe('open')
    expect(s.tables.tasks[0].location).toBeNull()
  })

  it('gives the model plain words, not the database\'s, when a write is refused', async () => {
    const s = fakeDb(tables(), (table, op) => (table === 'plan_suggestions' && op === 'update' ? 'new row violates row-level security policy for table "plan_suggestions"' : null))
    const out = await applyTalkTool(s.db, shared, 'drop_suggestion', { key: 'eat:pizza', reason: 'No' })
    expect(out.changed).toBe(false)
    expect(out.result).not.toMatch(/row-level|policy/)
  })

  it('add_checklist_item with private puts the item on the person\'s own private half, making it when needed', async () => {
    // As the database: a new suggestion is open.
    const s = fakeDb(tables(), undefined, (t, r) => (t === 'plan_suggestions' ? { status: 'open', ...r } : r))
    const out = await applyTalkTool(s.db, shared, 'add_checklist_item', { key: 'pack', group: 'Medicine', text: 'Pills', private: true })
    expect(out.changed).toBe(true)
    const sharedRow = s.tables.plan_suggestions.find((r) => r.id === 's-pack')!
    expect(JSON.stringify(sharedRow.payload)).not.toContain('Pills')
    const priv = s.tables.plan_suggestions.find((r) => r.key === 'pack:private')!
    expect(priv).toMatchObject({ task_id: 'trip', scope: 'individual', part: 'packing', kind: 'checklist', run_id: 'r0' })
    expect(priv).not.toHaveProperty('user_id')
    expect((priv.payload as { groups: unknown[] }).groups).toEqual([{ name: 'Medicine', private: true, items: [{ text: 'Pills' }] }])
    // A second private item goes on the same row.
    await applyTalkTool(s.db, shared, 'add_checklist_item', { key: 'pack', group: 'Medicine', text: 'Plasters', private: true })
    expect(s.tables.plan_suggestions.filter((r) => r.key === 'pack:private')).toHaveLength(1)
    expect((s.tables.plan_suggestions.find((r) => r.key === 'pack:private')!.payload as { groups: { items: unknown[] }[] }).groups[0].items).toHaveLength(2)
  })

  it('add_checklist_item with private on a row that is already private adds it there', async () => {
    const t = tables()
    t.plan_suggestions[2].scope = 'individual'
    const s = fakeDb(t)
    expect((await applyTalkTool(s.db, shared, 'add_checklist_item', { key: 'pack', group: 'Medicine', text: 'Pills', private: true })).changed).toBe(true)
    expect(s.tables.plan_suggestions.some((r) => r.key === 'pack:private')).toBe(false)
    expect(JSON.stringify(s.tables.plan_suggestions[2].payload)).toContain('Pills')
  })

  it('remember with household: true writes the household note', async () => {
    const s = fakeDb(tables())
    const out = await applyTalkTool(s.db, shared, 'remember', { fact: 'We never eat before 7', household: true })
    expect(out.changed).toBe(true)
    expect(s.tables.notes).toHaveLength(1)
    expect(s.tables.notes[0]).toMatchObject({ title: HOUSEHOLD_TITLE, scope: 'compound', content: '- We never eat before 7' })
  })

  it('remember keeps a private trip’s facts in the personal note even if household is asked for', async () => {
    const s = fakeDb(tables())
    await applyTalkTool(s.db, priv, 'remember', { fact: 'I like window seats', household: true })
    expect(s.tables.notes[0]).toMatchObject({ title: REMEMBER_TITLE, user_id: ME })
    expect(s.tables.notes[0].scope).toBeUndefined()
  })

  it('rewrite_suggestion on a kept row returns an error result and changes nothing', async () => {
    const s = fakeDb(tables())
    const out = await applyTalkTool(s.db, shared, 'rewrite_suggestion', { key: 'todo:museum', title: 'Other museum' })
    expect(out.changed).toBe(false)
    expect(out.result).toMatch(/kept/)
    expect(s.writes).toHaveLength(0)
  })

  it('rewrite_suggestion updates an open row’s words and leaves its owner alone', async () => {
    const s = fakeDb(tables())
    const out = await applyTalkTool(s.db, shared, 'rewrite_suggestion', { key: 'eat:pizza', title: 'Pizza by the river', fit: 'After the train' })
    expect(out.changed).toBe(true)
    const row = s.tables.plan_suggestions.find((r) => r.id === 's-open')!
    expect(row.user_id).toBe('user-other')
    expect(row.payload).toMatchObject({ title: 'Pizza by the river', why: 'Liam loves it', fit: 'After the train' })
    expect(s.writes[0].values).not.toHaveProperty('user_id')
  })

  it('rewrite_suggestion will not put a private group on a shared row', async () => {
    const s = fakeDb(tables())
    const out = await applyTalkTool(s.db, shared, 'rewrite_suggestion', { key: 'pack', groups: [{ name: 'Medicine', private: true, items: [{ text: 'Pills' }] }] })
    expect(out.changed).toBe(false)
    expect(s.writes).toHaveLength(0)
  })

  it('an unknown key is an error result', async () => {
    const s = fakeDb(tables())
    const out = await applyTalkTool(s.db, shared, 'drop_suggestion', { key: 'nope', reason: 'x' })
    expect(out).toMatchObject({ changed: false })
    expect(out.result).toMatch(/No open suggestion|No suggestion/)
  })

  it('drop_suggestion marks an open row dropped with the reason', async () => {
    const s = fakeDb(tables())
    const out = await applyTalkTool(s.db, shared, 'drop_suggestion', { key: 'eat:pizza', reason: 'Closed that week' })
    expect(out.changed).toBe(true)
    expect(s.tables.plan_suggestions.find((r) => r.id === 's-open')).toMatchObject({ status: 'dropped', reason: 'Closed that week' })
  })

  it('adds a checklist item to a group, making the group when needed, without duplicates', async () => {
    const s = fakeDb(tables())
    await applyTalkTool(s.db, shared, 'add_checklist_item', { key: 'pack', group: 'Clothes', text: 'Gloves' })
    await applyTalkTool(s.db, shared, 'add_checklist_item', { key: 'pack', group: 'Games', text: 'Cards' })
    const again = await applyTalkTool(s.db, shared, 'add_checklist_item', { key: 'pack', group: 'clothes', text: 'gloves' })
    expect(again.changed).toBe(false)
    const groups = (s.tables.plan_suggestions.find((r) => r.id === 's-pack')!.payload as { groups: { name: string; items: { text: string }[] }[] }).groups
    expect(groups).toEqual([
      { name: 'Clothes', items: [{ text: 'Coats' }, { text: 'Hats' }, { text: 'Gloves' }] },
      { name: 'Games', items: [{ text: 'Cards' }] },
    ])
  })

  it('removes a checklist item, dropping a group left empty', async () => {
    const t = tables()
    ;(t.plan_suggestions[2].payload as { groups: unknown[] }).groups.push({ name: 'Games', items: [{ text: 'Cards' }] })
    const s = fakeDb(t)
    expect((await applyTalkTool(s.db, shared, 'remove_checklist_item', { key: 'pack', text: 'cards' })).changed).toBe(true)
    expect((await applyTalkTool(s.db, shared, 'remove_checklist_item', { key: 'pack', text: 'Skis' })).changed).toBe(false)
    const groups = (s.tables.plan_suggestions.find((r) => r.id === 's-pack')!.payload as { groups: { name: string }[] }).groups
    expect(groups.map((g) => g.name)).toEqual(['Clothes'])
  })

  it('checklist tools refuse a row that is not a checklist', async () => {
    const s = fakeDb(tables())
    const out = await applyTalkTool(s.db, shared, 'add_checklist_item', { key: 'eat:pizza', group: 'x', text: 'y' })
    expect(out.changed).toBe(false)
  })

  it('set_hotel sets the trip task’s location', async () => {
    const s = fakeDb(tables())
    const out = await applyTalkTool(s.db, shared, 'set_hotel', { text: 'The Station Hotel, Main Street' })
    expect(out.changed).toBe(true)
    expect(s.tables.tasks[0].location).toBe('The Station Hotel, Main Street')
  })

  it('an unknown tool or missing input is an error result', async () => {
    const s = fakeDb(tables())
    expect((await applyTalkTool(s.db, shared, 'delete_everything', {})).changed).toBe(false)
    expect((await applyTalkTool(s.db, shared, 'set_hotel', { text: '  ' })).changed).toBe(false)
    expect((await applyTalkTool(s.db, shared, 'remember', { fact: '', household: false })).changed).toBe(false)
    expect(s.writes).toHaveLength(0)
  })
})

describe('talk prompt and tools', () => {
  it('declares exactly the six tools', () => {
    expect(TALK_TOOLS.map((t) => t.name).sort()).toEqual(['add_checklist_item', 'drop_suggestion', 'remember', 'remove_checklist_item', 'rewrite_suggestion', 'set_hotel'])
  })

  const ctx: TripContext = {
    trip: { id: 'trip', title: 'Family trip', first: '2027-02-11', last: '2027-02-14', location: null, scope: 'compound' },
    tz: 'America/New_York',
    legs: [], sameDays: [], routines: [], school: [], pastLists: [], known: { household: '- Mia is vegetarian', personal: '' }, today: '2026-12-19',
  }

  it('carries the trip, the open suggestions and the remember rule', () => {
    const open = [{ key: 'pack', part: 'packing', kind: 'checklist', scope: 'compound', payload: { title: 'Pack', groups: [{ name: 'Clothes', items: [{ text: 'Coats' }] }] } }]
    const sys = talkSystem(ctx, open)
    expect(sys).toContain('Just this trip, or always?')
    expect(sys).toContain('Family trip')
    expect(sys).toContain('Mia is vegetarian')
    expect(sys).toContain('pack')
    expect(sys).toContain('Coats')
    // household is for family facts only, never forced on by a family trip.
    expect(sys).toMatch(/household: true only for a fact about the whole family/)
    expect(sys).toMatch(/household: false for one person's own preference and for anything about health/)
    expect(sys).not.toContain('This trip is private')
    expect(sys).not.toContain('Suggestions already made')
    const privSys = talkSystem({ ...ctx, trip: { ...ctx.trip, scope: 'individual' } }, [])
    expect(privSys).toContain('This trip is private, so always household: false')
  })

  it('tags each open suggestion as shared with the household or private to the person', () => {
    const open = [
      { key: 'pack', part: 'packing', kind: 'checklist', scope: 'compound', payload: { title: 'Pack' } },
      { key: 'pack:private', part: 'packing', kind: 'checklist', scope: 'individual', payload: { title: 'Pack' } },
    ]
    const sys = talkSystem(ctx, open)
    expect(sys).toContain('[key pack] [shared with household]')
    expect(sys).toContain('[key pack:private] [private to you]')
    expect(sys).toMatch(/private: true/)
  })

  it('offers a private flag on add_checklist_item', () => {
    const add = TALK_TOOLS.find((t) => t.name === 'add_checklist_item')!
    expect(Object.keys(add.input_schema.properties)).toContain('private')
  })
})
