import { describe, expect, it } from 'vitest'
import type { TimelineItem } from '@/types/timeline'
import type { Task } from '@/types/task'
import type { Routine } from '@/types/actionable'
import { countUse, doneAnyway, inUse, weekdayHabits } from './learned'
import { aboutWho, daySays, noteFor, sortDay, toMoments, whoIsIn, type Moment, type Person } from './magicDay'
import { OPEN, ribbons } from './ribbons'
import type { LiveCard } from './liveDay'
import type { Placed } from './magicTimeline'

const day = new Date(2027, 0, 9)   // a Saturday
const at = (h: number, m = 0) => new Date(2027, 0, 9, h, m)
const people: Person[] = ['Dana', 'Sam', 'Mia', 'Liam'].map((name, i) => ({ id: name.toLowerCase(), name, initial: name[0], kid: i > 1, night: '#fff', day: '#000' }))
const routine = (id: string, over: object = {}) => ({ id: `routine-${id}`, type: 'routine', title: `Routine ${id}`, startTime: at(9), endTime: null, completed: false, originalRoutine: { id, created_at: '2026-01-01T00:00:00Z', ...over } }) as unknown as TimelineItem
const todo = (id: string, over: Partial<Task> = {}, item: Partial<TimelineItem> = {}) => ({ id: `task-${id}`, type: 'task', title: `To-do ${id}`, startTime: null, endTime: null, completed: !!over.completed, originalTask: { id, title: `To-do ${id}`, completed: false, ...over }, ...item }) as unknown as TimelineItem
const never = { routine: () => false, task: () => false }
const sort = (over: Partial<Parameters<typeof sortDay>[0]>) => sortDay({ items: [], todo: [], use: new Map(), kept: never, touched: () => false, day, isToday: true, now: at(8), ...over })

describe('what the family still does', () => {
  it('counts days, not ticks, and folds the slots of one routine together', () => {
    const row = (entity_id: string, date: string, status = 'completed') => ({ entity_id, date, status })
    expect(countUse([row('a#0', '2027-01-01'), row('a#1', '2027-01-01'), row('a', '2027-01-02'), row('b', '2027-01-01', 'skipped')])).toEqual(new Map([['a', 2]]))
  })
  it('puts an unused routine away, and never one that is new, done, pinned or brought back', () => {
    const use = new Map([['used', 2], ['once', 1]])
    const shows = (i: TimelineItem, keep?: (id: string) => boolean) => inUse(i, use, at(8), keep)
    expect(shows(routine('used'))).toBe(true)
    expect(shows(routine('once'))).toBe(false)
    expect(shows(routine('new', { created_at: '2027-01-02T00:00:00Z' }))).toBe(true)
    expect(shows({ ...routine('done'), completed: true })).toBe(true)
    expect(shows(routine('pin', { show_on_day_grid: true }))).toBe(true)
    expect(shows(routine('back'), (id) => id === 'back')).toBe(true)
  })
  it('brings in what is really done, though its Today switch is off', () => {
    const r = (id: string, over: Partial<Routine> = {}) => ({ id, name: id, show_on_timeline: false, time_of_day: '19:30:00', parent_routine_id: null, ...over }) as Routine
    const out = doneAnyway([r('bed'), r('teeth', { parent_routine_id: 'bed', time_of_day: null }), r('dinner'), r('tidy', { time_of_day: null })], new Map([['teeth', 16], ['dinner', 1], ['tidy', 5]]))
    expect(out.routines.filter((x) => x.show_on_timeline).map((x) => x.id)).toEqual(['bed', 'teeth'])
    // A list of steps is used when its steps are.
    expect((out.use as Map<string, number>).get('bed')).toBe(16)
    expect(doneAnyway([r('bed')], 'unknown').routines[0].show_on_timeline).toBe(false)
  })
  it('hides nothing when the history could not be read', () => {
    const { items, away } = sort({ items: [routine('x')], use: 'unknown' })
    expect(items).toHaveLength(1)
    expect(away).toHaveLength(0)
  })
  it('puts away by name, so it can be brought back', () => {
    const { items, away } = sort({ items: [routine('x')] })
    expect(items).toHaveLength(0)
    expect(away).toEqual([{ id: 'routine-x', title: 'Routine x', kind: 'routine', note: '9:00 AM' }])
    expect(sort({ items: [routine('x')], touched: () => true }).items).toHaveLength(1)
  })
})

describe('the lanterns', () => {
  const past = new Date(2027, 0, 4)
  it('lets an undone thing drop off the next day, and keeps a deadline until it is done', () => {
    const { lanterns, away } = sort({ todo: [todo('slipped', { scheduledFor: past }), todo('due', { dueOn: past })] })
    expect(lanterns.map((i) => i.id)).toEqual(['task-due'])
    expect(away.map((a) => [a.id, a.kind])).toEqual([['task-slipped', 'task']])
  })
  it('shows at most three, due today first, and says which deadlines it left out', () => {
    const { lanterns, away } = sort({ todo: [todo('a'), todo('b'), todo('late1', { dueOn: past }), todo('late2', { dueOn: past }), todo('now', { dueOn: day })] })
    expect(lanterns.map((i) => i.id)).toEqual(['task-now', 'task-a', 'task-b'])
    expect(away.filter((a) => a.kind === 'due')).toHaveLength(2)
    expect(away[0].note).toBe('Was due Mon, Jan 4')
  })
  it('never leaves out what they just talked about, or brought back', () => {
    const list = ['a', 'b', 'c', 'd'].map((id) => todo(id, { scheduledFor: past }))
    expect(sort({ todo: list, touched: () => true }).lanterns).toHaveLength(4)
    expect(sort({ todo: list, kept: { ...never, task: (id) => id === 'task-c' } }).lanterns.map((i) => i.id)).toEqual(['task-c'])
  })
  it('does not call something due next week due now', () => {
    const { lanterns, away } = sort({ todo: [...['a', 'b', 'c'].map((id) => todo(id, { dueOn: day })), todo('later', { dueOn: new Date(2027, 0, 12) })] })
    expect(lanterns).toHaveLength(3)
    expect(away.map((a) => [a.id, a.kind])).toEqual([['task-later', 'soon']])
  })
  it('loses nothing: everything open is a lantern or put away', () => {
    const list = [...Array(9)].map((_, i) => todo(`${i}`, i % 3 ? (i % 2 ? { dueOn: past } : { scheduledFor: past }) : {}))
    const { lanterns, away } = sort({ todo: [...list, routine('r')] })
    expect(new Set([...lanterns.map((i) => i.id), ...away.map((a) => a.id)])).toEqual(new Set([...list.map((i) => i.id), 'routine-r']))
  })
})

describe('what it learned about Saturdays', () => {
  const done = (title: string, d: Date, over: Partial<Task> = {}) => ({ id: `${title}${d}`, title, completed: true, completedAt: d, scheduledFor: d, ...over }) as Task
  const sat = (ago: number, h = 9, m = 0) => new Date(2027, 0, 9 - 7 * ago, h, m)
  const learn = (tasks: Task[], over: object = {}) => weekdayHabits({ tasks, day, onDay: [], quiet: new Set(), ...over })
  it('offers on the third Saturday what was done on two, at its usual time', () => {
    const found = learn([done('Wash the car', sat(1, 9, 10)), done('wash the car!', sat(2, 9, 20))])
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ time: '09:15', why: 'You did this on 2 of the last few Saturdays.' })
  })
  it('needs two Saturdays, and one of them lately', () => {
    expect(learn([done('Wash the car', sat(1))])).toEqual([])
    expect(learn([done('Wash the car', sat(1)), done('Wash the car', sat(1, 15))])).toEqual([])
    expect(learn([done('Wash the car', sat(1)), done('Wash the car', new Date(2027, 0, 5))])).toEqual([])
    expect(learn([done('Wash the car', sat(4)), done('Wash the car', sat(5))])).toEqual([])
  })
  it('stays out of the way of what is there, waiting, or not wanted', () => {
    const two = [done('Wash the car', sat(1)), done('Wash the car', sat(2))]
    expect(learn(two, { onDay: ['Wash the car'] })).toEqual([])
    expect(learn([...two, { id: 'o', title: 'Wash the car', completed: false } as Task])).toEqual([])
    expect(learn(two, { quiet: new Set([learn(two)[0].key]) })).toEqual([])
  })
})

const card = (title: string, start: Date, end: Date, who: string[] | undefined, over: Partial<LiveCard> = {}): Placed =>
  ({ card: { kind: 'card', key: title, title, detail: '', start, end, hasEnd: true, room: '', small: false, done: false, drafted: false, people: who, ...over } as LiveCard, lane: 0, parts: [] }) as unknown as Placed
const moments = (...cards: Placed[]) => toMoments(cards, people, 'sam')

describe('who is in a moment', () => {
  const part = { kidId: 'liam', name: 'Liam', block: { id: 'b', start: '08:00', what: 'Walk', goal: '', earns: true }, card: {} } as unknown as Placed['parts'][number]
  it('keeps the grown-ups on a shared thing once a child has goals in it', () => {
    expect(moments({ ...card('Trip to the pool', at(8), at(10), undefined), parts: [part] })[0].who).toEqual([1, 3])
    expect(moments({ ...card('Family walk', at(8), at(10), undefined), parts: [part] })[0].who).toEqual([0, 1, 2, 3])
    expect(moments({ ...card('Family walk', at(8), at(10), ['dana']), parts: [part] })[0].who).toEqual([0, 3])
  })
  it('reads whose an event is from its name when nobody was put on it', () => {
    const who = (title: string, itemId = 'event-1') => whoIsIn({ title, itemId }, people, 'sam')
    expect(who('Mia’s recital')).toEqual(['mia'])
    expect(who('Mia and Liam dentist')).toEqual(['mia', 'liam'])
    expect(who('Lunch with Dana')).toEqual(['sam', 'dana'])
    expect(who('Liam skating with Dana')).toEqual(['liam', 'dana'])
    expect(who('Miami call')).toEqual(['sam'])
    expect(who('Pick up Liam', 'task-1')).toEqual(['sam'])
    // A to-do you do with a child is on their line too; with a grown-up it stays yours.
    expect(who('Ice skating with Mia and Liam', 'task-1')).toEqual(['sam', 'mia', 'liam'])
    expect(who('Take the kids to the park', 'task-1')).toEqual(['sam', 'mia', 'liam'])
    // The same for whoever looks at the page, when it is on one grown-up's list.
    expect(moments(card('Ice skating with Mia and Liam, Oak Rink', at(15), at(17), ['dana']))[0].who).toEqual([0, 2, 3])
    expect(moments(card('Ice skating with Mia and Liam, Oak Rink', at(15), at(17), ['sam']))[0].who).toEqual([1, 2, 3])
    expect(who('Settle the pickup with Dana', 'task-1')).toEqual(['sam'])
    expect(who('Sign both kids up for camp', 'task-1')).toEqual(['sam'])
    // The page names you when nobody is named; a family thing is still everyone's.
    expect(moments(card('Family walk', at(8), at(10), ['sam']))[0].who).toEqual([0, 1, 2, 3])
  })
  it('gathers the steps of one bedtime, and nothing else', () => {
    const small = { small: true }
    const found = moments(card('Dinner', at(18), at(18, 45), undefined), card('Upstairs', at(19, 30), at(19, 30), ['mia', 'liam'], small), card('Read together', at(20), at(20), ['mia', 'liam'], small), card('Lights out', at(20, 30), at(20, 30), ['mia', 'liam'], small))
    expect(found.map((m) => m.title)).toEqual(['Dinner', 'Kids to bed'])
    expect(found[1].steps?.map((s) => s.title)).toEqual(['Upstairs', 'Read together', 'Lights out'])
  })
  it('joins one everyday thing two children do at once, and keeps a check for each', () => {
    const small = (kid: string, done = false) => card('Puzzle round', at(18, 45), at(18, 45), [kid], { small: true, itemId: `routine-${kid}`, done })
    const found = moments(small('mia', true), small('liam'), card('Kids Bedtime routine', at(19, 30), at(19, 30), ['mia', 'liam'], { small: true }))
    expect(found.map((m) => [m.title, m.who])).toEqual([['Puzzle round', [2, 3]], ['Kids to bed', [2, 3]]])
    expect(found[0].steps?.map((s) => [s.title, s.itemId, s.done])).toEqual([['Mia', 'routine-mia', true], ['Liam', 'routine-liam', false]])
    expect(found[0].card.done).toBe(false)
  })
})

describe('where things go', () => {
  const day1 = moments(card('Camp forms', at(6), at(6, 20), undefined), card('Breakfast', at(7, 30), at(8), ['mia', 'liam']), card('Family walk', at(10), at(12), undefined), card('Lunch with the neighbors', at(12), at(13), ['dana']), card('Reading', at(12), at(13), ['liam']), card('Bed', at(20), at(21), ['mia', 'liam']))
  const overlap = (r: ReturnType<typeof ribbons>) => r.tiles.some((a, i) => r.tiles.some((b, j) => i < j && a.a < b.b && b.a < a.b && Math.abs(a.mid - b.mid) < (a.size + b.size) / 2))
  for (const [width, phone] of [[1440, false], [768, false], [390, true], [320, true]] as const) it(`keeps every card clear of the others at ${width}`, () => {
    const r = ribbons({ moments: day1, people: 4, width, phone, from: at(5, 45), to: at(22) })
    expect(overlap(r)).toBe(false)
    for (const t of r.tiles) { expect(t.mid - t.size / 2).toBeGreaterThanOrEqual(0); expect(t.mid + t.size / 2).toBeLessThanOrEqual(phone ? width : r.height); expect(t.b).toBeLessThanOrEqual(phone ? r.height : r.width) }
    expect(r.paths).toHaveLength(4)
    expect(r.paths.join('')).not.toMatch(/NaN|Infinity/)
  })
  it('never runs the clock backwards, and reads back the time it was given', () => {
    const r = ribbons({ moments: day1, people: 4, width: 1180, phone: false, from: at(5, 45), to: at(22) })
    const along = [6, 8, 9, 11, 13, 16, 19, 21].map((h) => r.pos(at(h)))
    expect([...along].sort((a, b) => a - b)).toEqual(along)
    expect(Math.abs(r.timeAt(r.pos(at(16))).getTime() - at(16).getTime())).toBeLessThan(1000)
  })
  it('names the time nobody has anything on', () => {
    const r = ribbons({ moments: day1, people: 4, width: 1180, phone: false, from: at(5, 45), to: at(22) })
    expect(r.open.map((o) => [o.from.getHours(), o.to.getHours()])).toEqual([[8, 10], [13, 20]])
    expect(OPEN).toBe(90)
  })
  it('draws an empty day', () => { expect(ribbons({ moments: [], people: 1, width: 390, phone: true, from: at(7), to: at(21) }).paths).toHaveLength(1) })
})

describe('what it says', () => {
  const list: Moment[] = moments(card('Camp forms', at(6), at(6, 20), undefined), card('Lunch', at(12), at(13), undefined))
  it('says what is now or next', () => {
    expect(daySays(list, 1, at(5, 45))).toEqual({ text: 'Camp forms', strong: 'in 15 minutes.' })
    expect(daySays(list, 1, at(6, 5))).toEqual({ text: 'Camp forms', strong: 'until 6:20 AM.' })
    expect(daySays(list, 1, at(8))).toEqual({ text: 'Open', strong: 'until 12:00 PM.' })
    expect(daySays(list, 1, at(15))).toEqual({ text: 'Nothing more', strong: 'has a time today.' })
  })
  it('puts a prepared line with the thing it is about, or nowhere', () => {
    const things = [{ title: 'Register both kids for Pine Hollow camp' }, { title: 'Lunch' }]
    expect(noteFor('Pine Hollow opens at 6:00. Have both kids’ grades ready.', things)).toBe(things[0])
    expect(noteFor('The plumber wrote back.', things)).toBeUndefined()
  })
})

describe('the people picked by name', () => {
  const about = (title: string, named: string[] = ['dana']) => aboutWho({ title, itemId: 'task-x' }, named, people, 'dana')
  it('counts who is put on a thing and who it names', () => {
    expect(about('Return the library books')).toEqual(['dana'])
    expect(about('Settle the pickup with Sam')).toEqual(['dana', 'sam'])
    expect(about('Order a desk for Mia', ['sam'])).toEqual(['sam', 'mia'])
    expect(about('Book the kids’ checkups')).toEqual(['dana', 'mia', 'liam'])
    expect(about('Plan the family trip')).toEqual(['dana', 'sam', 'mia', 'liam'])
  })
  it('hangs only what is theirs, and counts only theirs as due', () => {
    const due = { dueOn: day }
    const all = [todo('a', due), todo('b', due), todo('c', due), todo('d', due), todo('e', due), todo('f', due)]
    const his = new Set(['task-d', 'task-e', 'task-f', 'task-a'])
    const out = sort({ todo: all, theirs: (i) => his.has(i.id) })
    expect(out.lanterns.map((i) => i.id)).toEqual(['task-a', 'task-d', 'task-e'])
    expect(out.away.filter((a) => !a.other)).toMatchObject([{ id: 'task-f', kind: 'due' }])
    expect(out.away.filter((a) => a.other).map((a) => a.id).sort()).toEqual(['task-b', 'task-c'])
    // What was just talked about stays in sight.
    expect(sort({ todo: all, theirs: () => false, touched: (i) => i.id === 'task-b' }).lanterns.map((i) => i.id)).toEqual(['task-b'])
  })
})
