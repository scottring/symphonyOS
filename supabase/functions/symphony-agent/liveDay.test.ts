import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CANVAS_WRITE_TOOLS } from './canvasEvents'
import { changeSetFromInput } from './changeSet'
import { LIVE_DAY_PROMPT, LIVE_DAY_TOOLS, OTHERS_WORDS, liveDayBackground, liveDayFrom, liveDayPrefix, readNote, resolveEventMoves, toolsForLiveDay } from './liveDay'

type Row = Record<string, unknown>
/** Enough of the query builder for these reads; records what was asked. */
function fakeDb(rows: Row[]) {
  const asked: [string, ...unknown[]][] = []
  const like = (v: unknown, p: string) => new RegExp(`^${p.split('%').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i').test(String(v ?? ''))
  const from = () => {
    let out = rows
    const q: Record<string, unknown> = {
      select: () => q, order: () => q,
      eq: (c: string, v: unknown) => { asked.push(['eq', c, v]); out = out.filter((r) => r[c] === v); return q },
      in: (c: string, v: unknown[]) => { out = out.filter((r) => v.includes(r[c])); return q },
      ilike: (c: string, v: string) => { out = out.filter((r) => like(r[c], v)); return q },
      or: (f: string) => { const parts = f.split(',').map((p) => /^(\w+)\.(like|eq)\.(.*)$/.exec(p)!); out = out.filter((r) => parts.some(([, c, o, v]) => (o === 'eq' ? r[c] === v : like(r[c], v)))); return q },
      limit: (n: number) => { out = out.slice(0, n); return q },
      then: (go: (v: unknown) => void) => go({ data: out, error: null }),
    }
    return q
  }
  return { db: { from }, asked }
}
const ID = '11111111-2222-4333-8444-555555555555'
const note = (over: Row): Row => ({ id: ID, user_id: 'me', source: 'vault', updated_at: '2027-01-04T10:00:00Z', ...over })

describe('live day', () => {
  it('only a real date, and only on a plain turn', () => {
    expect(liveDayFrom({ date: '2027-01-05' }, true)).toEqual({ date: '2027-01-05' })
    expect(liveDayFrom({ date: '2027-01-05', cancels: true }, true)).toEqual({ date: '2027-01-05', cancels: true })
    expect(liveDayFrom({ date: '2027-01-05' }, false)).toBeNull()
    expect(liveDayFrom({ date: '2027-02-31' }, true)).toBeNull()
    expect(liveDayFrom(undefined, true)).toBeNull()
  })
  it('offers no tool that writes, and leaves other turns alone', () => {
    expect([...LIVE_DAY_TOOLS].filter((t) => CANVAS_WRITE_TOOLS.has(t))).toEqual([])
    expect(LIVE_DAY_TOOLS.has('symphony_remember')).toBe(false)
    const tools = [{ name: 'symphony_list_tasks' }, { name: 'symphony_create_task' }, { name: 'web_search' }]
    expect(toolsForLiveDay(tools, true).map((t) => t.name)).toEqual(['symphony_list_tasks', 'symphony_read_note'])
    expect(toolsForLiveDay(tools, false)).toBe(tools)
  })
  it('reads the web or other people\'s messages in one answer, never both', () => {
    const tools = [{ name: 'symphony_list_events' }, { name: 'symphony_search_email' }, { name: 'symphony_read_school_digest' }]
    expect(toolsForLiveDay(tools, true, true).map((t) => t.name)).toEqual(['symphony_list_events', 'symphony_read_note'])
    expect(toolsForLiveDay(tools, true, false)).toHaveLength(4)
    for (const t of OTHERS_WORDS) expect(LIVE_DAY_TOOLS.has(t)).toBe(true)
    const src = readFileSync('supabase/functions/symphony-agent/index.ts', 'utf8')
    expect(src).toContain('othersRead ? [] : web')
    expect(src).toContain('live && webTouched && OTHERS_WORDS.has(block.name)')
    expect(src).toContain('if (live && !webTouched && OTHERS_WORDS.has(block.name)) othersRead = true')
  })
  it('the handler refuses writes and appointment moves elsewhere, and keeps the web on', () => {
    const src = readFileSync('supabase/functions/symphony-agent/index.ts', 'utf8')
    expect(src).toContain('live && !LIVE_DAY_TOOLS.has(block.name)')
    expect(src).not.toContain('if (live) web = []')
    expect(src).toContain('movesEvents && !live')
    expect(src).toContain('surface === null && !guide && !direct')
  })
  it('knows the person from their own notes only', async () => {
    const { db } = fakeDb([
      note({ title: 'Overview', vault_path: 'context/sam-overview.md', content: 'Sam gardens.' }),
      note({ title: 'Brief', vault_path: 'daily/2027-01-05.md', content: 'Bring the seeds.' }),
      note({ title: 'Prep for Tuesday, January 5', vault_path: 'daily/2027-01-05-prep.md', content: 'Leave by nine.' }),
      note({ title: 'Garden plan', vault_path: 'projects/garden.md', content: 'secret detail' }),
      note({ title: 'Theirs', user_id: 'other', vault_path: 'context/family.md', content: 'not mine' }),
    ])
    const text = await liveDayBackground(db, 'me', '2027-01-05', '2027-01-04')
    expect(text).toContain('Sam gardens.')
    expect(text).toContain('Bring the seeds.')
    expect(text).toContain('Leave by nine.')
    expect(text).toContain('Garden plan')
    expect(text).not.toContain('secret detail')
    expect(text).not.toContain('not mine')
    expect(await liveDayBackground(fakeDb([]).db, 'me', '2027-01-05', '2027-01-05')).toBe('')
  })
  it('a failed read of the notes never stops the talk', async () => {
    expect(await liveDayBackground({ from: () => { throw new Error('down') } }, 'me', '2027-01-05', '2027-01-05')).toBe('')
  })
})

describe('what the talk is told about the draft', () => {
  // 2027-01-02: a walk taken off the draft with Undo came back, "re-added", with the next thing said.
  it('never puts back what was taken off with Undo, and puts whole-family things on everyone', () => {
    expect(LIVE_DAY_PROMPT).toMatch(/not on the waiting card was taken back on purpose: never put it back/)
    expect(LIVE_DAY_PROMPT).toMatch(/never say you "re-added" anything/)
    expect(LIVE_DAY_PROMPT).toMatch(/With no note about a waiting card, nothing is waiting/)
    expect(LIVE_DAY_PROMPT).toMatch(/every household member in assignees and context family/)
    expect(LIVE_DAY_PROMPT).toMatch(/A thing to do before an event .* is its own add with no time/)
  })
})

describe('readNote', () => {
  it('reads by title, in parts, and cites it', async () => {
    const { db } = fakeDb([note({ title: 'Garden', vault_path: 'projects/garden.md', content: 'a'.repeat(12_000) + 'END' })])
    const cited: { id: string; title: string }[] = []
    const first = await readNote(db, { title: 'garden' }, cited)
    expect(first).toContain('from=12000')
    expect(await readNote(db, { note_id: ID, from: 12_000 }, [])).toMatch(/END$/)
    expect(cited[0]).toMatchObject({ id: ID, title: 'Garden' })
  })
  it('asks which when several fit, and says when none does', async () => {
    const { db } = fakeDb([note({ title: 'Trip A' }), note({ id: ID.replace('1', '2'), title: 'Trip B' })])
    expect(await readNote(db, { title: 'Trip' }, [])).toContain('More than one')
    expect(await readNote(db, { title: 'Nope' }, [])).toContain('No note called')
    expect(await readNote(db, {}, [])).toMatch(/^Error/)
  })
})

describe('event_move and minutes', () => {
  const event = { id: ID, user_id: 'me', google_event_id: 'g2', calendar_id: 'cal', title: 'Tax call', start_time: '2027-01-05T19:00:00Z', end_time: '2027-01-05T19:45:00Z', all_day: false }
  const draft = (o: Row) => {
    const r = changeSetFromInput({ title: 'Day', ops: [{ op: 'event_move', title: 'x', event_id: ID, date: '2027-01-05', time: '11:00', ...o }] }, 'k')
    if ('error' in r) throw new Error(r.error)
    return r.set
  }
  it('fills in the real appointment', async () => {
    const r = await resolveEventMoves(fakeDb([event]).db, 'me', draft({}), 'America/New_York')
    expect('set' in r && r.set.ops[0]).toMatchObject({ title: 'Tax call', eventId: 'g2', calendarId: 'cal', seen: '2027-01-05T19:00:00.000Z', seenEnd: '2027-01-05T19:45:00.000Z' })
  })
  it('refuses someone else’s, an all-day one, and one already there', async () => {
    const go = (e: Row, o: Row = {}) => resolveEventMoves(fakeDb([{ ...event, ...e }]).db, 'me', draft(o), 'America/New_York')
    expect(await go({ user_id: 'other' })).toHaveProperty('error')
    expect(await go({ all_day: true })).toHaveProperty('error')
    expect(await go({}, { time: '14:00' })).toHaveProperty('error')
    expect(await go({}, { time: '14:00', minutes: 30 })).toHaveProperty('set')
  })
  it('takes an appointment off by its real id, all-day ones too, and never someone else’s', async () => {
    const cancel = (e: Row) => resolveEventMoves(fakeDb([{ ...event, ...e }]).db, 'me', draft({ op: 'event_cancel', date: undefined, time: undefined }), 'America/New_York')
    const r = await cancel({})
    expect('set' in r && r.set.ops[0]).toMatchObject({ op: 'event_cancel', title: 'Tax call', eventId: 'g2', calendarId: 'cal', seen: '2027-01-05T19:00:00.000Z' })
    const day = await cancel({ all_day: true })
    expect('set' in day && day.set.ops[0].seen).toBeUndefined()
    expect(await cancel({ user_id: 'other' })).toHaveProperty('error')
  })
  it('only an app that can take one off is told how', () => {
    expect(liveDayPrefix({ date: '2027-01-05' }, '')).not.toContain('event_cancel')
    expect(liveDayPrefix({ date: '2027-01-05', cancels: true }, '')).toContain('event_cancel')
    expect(readFileSync('supabase/functions/symphony-agent/index.ts', 'utf8')).toContain("!live?.cancels && parsed.set.ops.some((o) => o.op === 'event_cancel')")
  })
  it('checks minutes', () => {
    const add = (o: Row) => changeSetFromInput({ title: 'Day', ops: [{ op: 'add', title: 'Guitar', date: '2027-01-05', ...o }] }, 'k')
    expect(add({ time: '11:00', minutes: 60 })).toMatchObject({ set: { ops: [{ minutes: 60 }] } })
    expect(add({ minutes: 60 })).toHaveProperty('error')
    expect(add({ time: '11:00', minutes: 2 })).toHaveProperty('error')
  })
})

describe('several days', () => {
  const trip = { date: '2027-02-12', to: '2027-02-14' }
  it('takes two to fourteen days, and never quietly becomes one', () => {
    expect(liveDayFrom(trip, true)).toEqual(trip)
    expect(liveDayFrom({ ...trip, to: '2027-02-25' }, true)).not.toBeNull()
    for (const to of ['2027-02-26', '2027-02-12', '2027-02-11', '2027-02-30', 5]) expect(liveDayFrom({ ...trip, to }, true)).toBeNull()
  })
  it('names every day with its date, and a one-day talk is as it was', () => {
    const text = liveDayPrefix(trip, '')
    expect(text).toContain('Friday, February 12 = 2027-02-12; Saturday, February 13 = 2027-02-13; Sunday, February 14 = 2027-02-14')
    expect(text).not.toContain('The day on screen')
    expect(liveDayPrefix({ date: '2027-02-12' }, '')).not.toMatch(/Weekend|ends_on/)
    expect(liveDayPrefix({ date: '2027-02-12', spans: true }, '')).toContain('press Weekend or Longer')
  })
  it('a trip over several days is one add, only in this view', () => {
    const add = (o: Row, stretch = true) => changeSetFromInput({ title: 'Days', ops: [{ op: 'add', title: 'Cabin', date: '2027-02-12', ends_on: '2027-02-14', ...o }] }, 'k', { stretch })
    expect(add({})).toMatchObject({ set: { ops: [{ date: '2027-02-12', endsOn: '2027-02-14' }] } })
    expect(add({}, false)).toHaveProperty('error')
    expect(add({ time: '10:00' })).toHaveProperty('error')
    expect(add({ ends_on: '2027-02-12' })).toHaveProperty('error')
  })
  it('reads each day’s notes, and a saved trip only when it falls on these days', async () => {
    const plan = { first: '2027-02-13', last: '2027-02-16', title: 'Lake cabin' }
    const rows = [note({ title: 'Prep', vault_path: 'daily/2027-02-13-prep.md', content: 'Bring boots.' }), { user_id: 'me', source: 'x', plan }, { user_id: 'other', plan: { ...plan, title: 'Not mine' } }]
    const text = await liveDayBackground(fakeDb(rows).db, 'me', trip.date, '2027-02-10', trip.to)
    expect(text).toContain('Bring boots.')
    expect(await liveDayBackground(fakeDb([rows[1]]).db, 'me', trip.date, '2027-02-10', trip.to)).toContain('Lake cabin')
    expect(await liveDayBackground(fakeDb([rows[1]]).db, 'me', '2027-03-01', '2027-02-10', '2027-03-03')).toBe('')
    expect(await liveDayBackground(fakeDb([rows[2]]).db, 'me', trip.date, '2027-02-10', trip.to)).toBe('')
  })
  it('the handler leaves a kid’s waiting changes alone here', () => {
    const src = readFileSync('supabase/functions/symphony-agent/index.ts', 'utf8')
    expect(src).toContain('kids === null && Array.isArray(body.changeCard?.kids)')
    expect(src).toContain('stretch: !!live?.to')
  })
})
