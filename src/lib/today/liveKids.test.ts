import { describe, expect, it } from 'vitest'
import { buildLiveDay, type LiveCard } from './liveDay'
import { ideasIn, kidCards, sayTo, type LiveKidDay } from './liveKids'

const T = '2027-01-05', day = new Date(2027, 0, 5)
const part = (id: string, start: string, what: string) => ({ id, start, what, goal: `I do ${what}.`, earns: true })
const plan = { blocks: [part('a', '15:00', 'Reading'), part('b', '18:00', 'Dinner')], tomorrow: '', earnsFor: T, marks: {} }
const liam: LiveKidDay = { id: 'k', name: 'Liam', room: 'eroom', plan: { day: T, ...plan } }
const draft = { key: 's', title: 't', ops: [{ key: 'x', op: 'kid_day' as const, title: 'Liam’s day', kid: { kind: 'day' as const, kidId: 'k', kidName: 'Liam', owner: 'o', day: T, planWas: plan, plan: { ...plan, tomorrow: 'Zoo', blocks: [plan.blocks[0], { ...plan.blocks[1], start: '18:30' }, part('c', '20:00', 'Bed')] } } }] }
const cards = (rows: { kind: string }[]) => rows.filter((r): r is LiveCard => r.kind === 'card').map((c) => `${c.start.getHours()}:${String(c.start.getMinutes()).padStart(2, '0')} ${c.title} [${c.tag}] ${c.room}${c.small ? ' small' : ''}`)

describe('kids in the day\'s picture', () => {
  it('draws only what changes, in the kid\'s rooms, marked as theirs', () => {
    const d = buildLiveDay({ day, items: [], todo: [], set: draft, kids: [liam] })
    expect(cards(d.rows)).toEqual(['18:30 Dinner [Liam · Was 6:00] kitchen', '20:00 Bed [Liam · New] eroom'])
    expect(d.also).toEqual([])
    expect(d.kids).toEqual([{ key: 'x', title: 'Liam’s day', lines: ['The day after: Zoo'], hidden: false }])
  })
  it('shows the whole day when asked, the unchanged parts quietly', () => {
    expect(cards(kidCards(draft.ops, T, [liam], true))).toContain('15:00 Reading [Liam] read small')
    expect(buildLiveDay({ day, items: [], todo: [], set: null, kids: [liam] }).rows).toEqual([])
  })
  it('spells out a change to another day', () => {
    const d = buildLiveDay({ day: new Date(2027, 0, 4), items: [], todo: [], set: draft, kids: [], today: '2027-01-04' })
    expect(d.rows).toEqual([])
    expect(d.kids[0]).toMatchObject({ title: 'Liam’s day, tomorrow', lines: expect.arrayContaining(['8:00 Bed: I do Bed. (New)']) })
  })
  it('finds the words to say, and nothing else', () => {
    expect(sayTo('Sit near him.\n\nSay to Liam: “I’m right here.”')).toEqual({ name: 'Liam', words: 'I’m right here.' })
    expect(sayTo('**Say to Liam:** Three slow breaths.')).toEqual({ name: 'Liam', words: 'Three slow breaths.' })
    expect(sayTo('What should I say to him: nothing yet')).toBeNull()
    expect(sayTo('The TV part is free play now. Say to Liam: No TV today.')).toEqual({ name: 'Liam', words: 'No TV today.' })
    expect(ideasIn('Music helped Tuesday.\nIdea: Pick the song.\n2. **Idea:** Race the timer.')).toEqual({ ideas: ['Pick the song.', 'Race the timer.'], rest: 'Music helped Tuesday.' })
    expect(ideasIn('No idea: ask him.')).toEqual({ ideas: [], rest: 'No idea: ask him.' })
  })
})

describe('two kids doing the same thing', () => {
  const op = (kidId: string, kidName: string, blocks: typeof plan.blocks, planWas?: typeof plan) => ({ key: kidId, op: 'kid_day' as const, title: kidName, kid: { kind: 'day' as const, kidId, kidName, owner: 'o', day: T, ...(planWas ? { planWas } : {}), plan: { ...plan, blocks } } })
  const drawn = (...ops: ReturnType<typeof op>[]) => buildLiveDay({ day, items: [], todo: [], set: { ...draft, ops }, kids: [liam] }).rows.filter((r): r is LiveCard => r.kind === 'card')
  it('share one card, and a part only one has stays theirs', () => {
    expect(cards(drawn(op('m', 'Mia', [part('1', '14:00', 'Play at Ana’s'), part('2', '16:00', 'Bath')]), op('k', 'Liam', [part('9', '14:00', 'Play at Ana’s')]))))
      .toEqual(['14:00 Play at Ana’s [Mia and Liam · New] pals', '16:00 Bath [Mia · New] ubath'])
  })
  it('says whose is whose where the words or the change differ', () => {
    const [c] = drawn(op('m', 'Mia', [{ ...part('1', '18:30', 'Dinner'), goal: 'I help.' }]), op('k', 'Liam', [plan.blocks[0], { ...plan.blocks[1], start: '18:30' }], plan))
    expect(c).toMatchObject({ tag: 'Mia · New, Liam · Was 6:00', detail: 'Mia: I help. Liam: I do Dinner.' })
  })
})
