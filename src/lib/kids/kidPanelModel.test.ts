import { describe, expect, it } from 'vitest'
import { buildKidRoutines, clockLabel, detailOf, headTitle, isNightStep, sameStepName } from './kidPanelModel'
import type { KidRow, MemberDayModel } from '@/lib/wall/kidDayModel'

const KALEB = 'kaleb'
const ELLA = 'ella'
const row = (id: string, title: string, timeOfDay: string | null, done = false, by?: string[]): KidRow =>
  ({ entityType: 'routine', id, title, done, timeOfDay, target: null, ...(by ? { by } : {}) })

function model(over: Partial<MemberDayModel> = {}): MemberDayModel {
  return {
    needed: [], reading: null, school: null, homework: [], papers: [], notices: [],
    collections: [], bands: { morning: [], afternoon: [], evening: [], anytime: [] }, isEmpty: false,
    ...over,
  }
}

const at = (h: number, m = 0) => new Date(2026, 11, 10, h, m)

const thursday = model({
  collections: [
    { id: 'm', title: 'School morning', timeOfDay: '06:45', rows: [
      row('wake', 'Wake the kids', '06:45', false, ['scott']), row('off', 'Pull-up off and underwear on', null, true, [KALEB]),
      row('dress', 'Get dressed', null, true), row('bag', 'Bag packed: homework folder, take-home folder', '07:15'),
    ] },
    { id: 'home', title: 'Home from school', timeOfDay: '17:45', rows: [row('folder', 'Empty take-home folder', null)] },
    { id: 'jax', title: 'Jax Evening Routine', timeOfDay: '18:00', rows: [row('jaxd', 'Feed Jax dinner', '18:00')] },
    { id: 'bed', title: 'Kids Bedtime routine', timeOfDay: '19:30', rows: [
      row('teeth', 'Upstairs, brush teeth', '19:30', true), row('pee', 'Pee', null, false, [KALEB]),
      row('read', 'In bed for reading', '20:15'), row('alarm', 'Pee alarm on', null, false, [KALEB]), row('out', 'Lights out', '20:30'),
    ] },
  ],
  bands: {
    morning: [row('jaxb', 'Jax’s breakfast', '07:00', false, [ELLA])],
    afternoon: [], evening: [row('tidy', 'Straighten up the living room', '19:15')], anytime: [row('rooms', 'Tidy bedrooms', null)],
  },
})

describe('buildKidRoutines', () => {
  it('wake-up is the morning routine; go-to-sleep is the bedtime one, not Home from school or Jax', () => {
    const r = buildKidRoutines(thursday, KALEB, at(19, 50))
    expect(r.wake?.title).toBe('School morning')
    expect(r.sleep?.title).toBe('Kids Bedtime routine')
  })

  it('a kid sees their own steps and the shared ones, never a grown-up’s or the other kid’s', () => {
    const kaleb = buildKidRoutines(thursday, KALEB, at(19, 50))
    expect(kaleb.sleep?.steps.map((s) => s.head)).toEqual(['Upstairs', 'Pee', 'In bed for reading', 'Pee alarm on', 'Lights out'])
    expect(kaleb.wake?.steps.map((s) => s.head)).toEqual(['Pull-up off and underwear on', 'Get dressed', 'Bag packed'])
    const ella = buildKidRoutines(thursday, ELLA, at(19, 50))
    expect(ella.sleep?.steps.map((s) => s.head)).toEqual(['Upstairs', 'In bed for reading', 'Lights out'])
  })

  it('her own loose routine timed inside the morning joins it at its time; ones outside the routine do not', () => {
    const ella = buildKidRoutines(thursday, ELLA, at(7, 5))
    expect(ella.wake?.steps.map((s) => s.head)).toEqual(['Get dressed', 'Jax’s breakfast', 'Bag packed'])
    expect(ella.sleep?.steps.map((s) => s.head)).not.toContain('Straighten up the living room')
  })

  // 2026-12-13: Sunday's "Kids put clothes away 7:30" sat twelfth of
  // thirteen, after "Into bed".
  const bedtime = (upstairs: string, loose: KidRow[]) => buildKidRoutines(model({
    collections: [{ id: 'bed', title: 'Kids Bedtime routine', timeOfDay: '19:30', rows: [
      row('up', 'Upstairs', upstairs), row('teeth', 'Brush your teeth', null), row('pj', 'Pajamas on', null),
      row('read', 'Read with Mommy or Daddy', '20:15'), row('in', 'Into bed, read until lights out', null), row('out', 'Lights out', '20:30'),
    ] }],
    bands: { morning: [], afternoon: [], evening: loose, anytime: [] },
  }), KALEB, at(19, 30)).sleep?.steps.map((s) => s.head)

  it('a loose chore at the routine’s start comes first, whether the first step has a later time or none', () => {
    const rest = ['Upstairs', 'Brush your teeth', 'Pajamas on', 'Read with Mommy or Daddy', 'Into bed', 'Lights out']
    const away = row('away', 'Kids put clothes away', '19:30')
    expect(bedtime('19:45', [away])).toEqual(['Kids put clothes away', ...rest])
    expect(bedtime('19:30', [away])).toEqual(['Kids put clothes away', ...rest])
    expect(bedtime('19:45', [away, row('cat', 'Feed the cat', '19:30')])).toEqual(['Kids put clothes away', 'Feed the cat', ...rest])
  })

  it('an untimed step keeps the time of the step before it, so a loose chore never lands after a later one', () => {
    expect(bedtime('19:45', [row('vit', 'Vitamins', '20:00')]))
      .toEqual(['Upstairs', 'Brush your teeth', 'Pajamas on', 'Vitamins', 'Read with Mommy or Daddy', 'Into bed', 'Lights out'])
  })

  it('a step shows a time only when it has its own', () => {
    const r = buildKidRoutines(thursday, KALEB, at(19, 50))
    expect(r.sleep?.steps.map((s) => s.time)).toEqual([null, null, '20:15', null, '20:30'])
  })

  it('opens on wake-up before noon and go-to-sleep from noon', () => {
    expect(buildKidRoutines(thursday, KALEB, at(7, 0)).showing).toBe('wake')
    expect(buildKidRoutines(thursday, KALEB, at(11, 59)).showing).toBe('wake')
    expect(buildKidRoutines(thursday, KALEB, at(12, 0)).showing).toBe('sleep')
  })

  it('a weekend (no school morning) has only go-to-sleep, and opens on it in the morning too', () => {
    const sat = model({ collections: thursday.collections.filter((c) => c.id !== 'm') })
    const r = buildKidRoutines(sat, KALEB, at(9, 0))
    expect(r.wake).toBeNull()
    expect(r.showing).toBe('sleep')
  })

  it('counts what is done', () => {
    expect(buildKidRoutines(thursday, KALEB, at(19, 50)).sleep?.doneCount).toBe(1)
  })

  it('nothing to show without routines', () => {
    expect(buildKidRoutines(model(), KALEB, at(19, 0))).toEqual({ wake: null, sleep: null, check: null, showing: null })
  })
})

describe('a checklist', () => {
  // Kaleb's checklist: four things during the day, four at night; the night
  // ones are the same steps as in his go-to-sleep routine.
  const bedtime = { id: 'bed', title: 'Going to sleep', timeOfDay: '19:30', rows: [
    row('teeth-pm', 'Brush teeth', null), row('pjs', 'Pajamas on', null),
    row('pee1', 'Pee before reading', null, false, [KALEB]), row('read', 'Read with Mommy or Daddy', null),
    row('pee2', 'Pee again after reading', null, true, [KALEB]), row('pad', 'Check the bed padding', null, false, [KALEB]),
    row('alarm', 'Pee alarm on', null, false, [KALEB]), row('bed2', 'Into bed', null), row('out', 'Lights out', '20:30'),
  ] }
  const list = { id: 'list', title: 'Dry-night checklist', timeOfDay: null, rows: [
    row('water', 'Drink water: most in the morning and at lunch, less after dinner', null, true, [KALEB]),
    row('home', 'Pee every time you get home', null, false, [KALEB]),
    row('soda', 'No soda or fizzy drinks', null, false, [KALEB]),
    row('poop', 'Poop every day', null, false, [KALEB]),
    row('c-pee1', 'Pee before reading', null, true, [KALEB]),
    row('c-pee2', 'Pee again after reading', null, false, [KALEB]),
    row('c-pad', 'Check the bed padding.', null, false, [KALEB]),
    row('c-alarm', 'pee alarm ON', null, false, [KALEB]),
  ] }
  const morning = { id: 'm', title: 'School morning', timeOfDay: '06:45', rows: [row('teeth-am', 'Brush teeth', null)] }
  const day = model({ collections: [morning, bedtime, list] })

  it('is a third list: day things first, then night ones', () => {
    const r = buildKidRoutines(day, KALEB, at(16, 0))
    expect(r.check?.title).toBe('Dry-night checklist')
    expect(r.check?.time).toBeNull()
    expect(r.check?.steps.map((s) => [s.head, s.section])).toEqual([
      ['Drink water', 'day'], ['Pee every time you get home', 'day'], ['No soda or fizzy drinks', 'day'], ['Poop every day', 'day'],
      ['Pee before reading', 'night'], ['Pee again after reading', 'night'], ['Check the bed padding.', 'night'], ['pee alarm ON', 'night'],
    ])
    expect(r.showing).toBe('sleep')
  })

  it('a night step is the same step as in go-to-sleep: done in either list is done in both', () => {
    const r = buildKidRoutines(day, KALEB, at(20, 0))
    const done = (steps: { head: string; done: boolean }[] | undefined) => steps?.filter((s) => s.done).map((s) => s.head)
    // Ticked in the checklist (pee before reading) and in go-to-sleep (pee again).
    expect(done(r.check?.steps)).toEqual(['Drink water', 'Pee before reading', 'Pee again after reading'])
    expect(done(r.sleep?.steps)).toEqual(['Pee before reading', 'Pee again after reading'])
    expect(r.sleep?.doneCount).toBe(2)
    expect(r.check?.doneCount).toBe(3)
  })

  it('each paired step knows its twin, so a tick can write both', () => {
    const r = buildKidRoutines(day, KALEB, at(20, 0))
    const twinIds = (steps: { key: string; twins: KidRow[] }[] | undefined, key: string) => steps?.find((s) => s.key === key)?.twins.map((t) => t.id)
    expect(twinIds(r.check?.steps, 'routine:c-pad')).toEqual(['pad'])
    expect(twinIds(r.check?.steps, 'routine:c-alarm')).toEqual(['alarm'])
    expect(twinIds(r.sleep?.steps, 'routine:pee1')).toEqual(['c-pee1'])
    expect(twinIds(r.check?.steps, 'routine:water')).toEqual([])
    expect(twinIds(r.sleep?.steps, 'routine:read')).toEqual([])
  })

  it('never pairs wake-up with go-to-sleep, even with the same words', () => {
    const r = buildKidRoutines(day, KALEB, at(7, 0))
    expect(r.wake?.steps[0].twins).toEqual([])
    expect(r.sleep?.steps[0].twins).toEqual([])
  })

  it('only an untimed routine named a checklist, and only the kid’s own', () => {
    const named = model({ collections: [bedtime, { ...list, title: 'Afternoon jobs' }] })
    expect(buildKidRoutines(named, KALEB, at(16, 0)).check).toBeNull()
    expect(buildKidRoutines(day, ELLA, at(16, 0)).check).toBeNull()
  })

  it('with no go-to-sleep today, the checklist still stands alone, every step during the day', () => {
    const r = buildKidRoutines(model({ collections: [list] }), KALEB, at(16, 0))
    expect(r.showing).toBe('check')
    expect(r.check?.steps.every((s) => s.section === 'day' && s.twins.length === 0)).toBe(true)
  })

  it('same step means the same words, whatever the capitals and punctuation', () => {
    expect(sameStepName('Check the bed padding.')).toBe(sameStepName('check the BED padding'))
    expect(sameStepName('Pee')).not.toBe(sameStepName('Pee again'))
  })
})

describe('dry or wet', () => {
  const withNight = (over: Partial<KidRow>) => model({
    collections: [{ id: 'list', title: 'Dry-night checklist', timeOfDay: null, rows: [
      { ...row('night', 'Dry or wet?', null, false, [KALEB]), ...over }, row('soda', 'No soda or fizzy drinks', null, false, [KALEB]),
    ] }],
  })
  const nightStep = (nightMark: 'dry' | 'wet' | null) => buildKidRoutines(withNight({}), KALEB, at(6, 55), { nightMark }).check!.steps.find((s) => s.title === 'Dry or wet?')!

  it('a step named "Dry or wet?" (either way round) is a choice; other steps are not', () => {
    expect(isNightStep('Dry or wet?')).toBe(true)
    expect(isNightStep('Wet or dry this morning')).toBe(true)
    expect(isNightStep('Dry off')).toBe(false)
    expect(isNightStep('Wet sheets off the bed (if you peed)')).toBe(false)
    expect(buildKidRoutines(withNight({}), KALEB, at(7)).check!.steps.find((s) => s.title.startsWith('No soda'))!.night).toBeUndefined()
  })

  it('shows this morning’s answer, and is done once answered, either way', () => {
    expect(nightStep(null)).toMatchObject({ done: false, night: { mark: null } })
    expect(nightStep('dry')).toMatchObject({ done: true, night: { mark: 'dry' } })
    expect(nightStep('wet')).toMatchObject({ done: true, night: { mark: 'wet' } })
  })

  it('it is a morning thing: its own "when you wake up" section, first, and counts as done', () => {
    const check = buildKidRoutines(withNight({}), KALEB, at(7), { nightMark: 'wet' }).check!
    expect(check.steps[0]).toMatchObject({ title: 'Dry or wet?', section: 'wake' })
    expect(check.doneCount).toBe(1)
  })
})

describe('words', () => {
  it('the head is what a kid reads; the rest is for the close-up', () => {
    expect(headTitle('Bag packed: homework folder, take-home folder')).toBe('Bag packed')
    expect(detailOf('Bag packed: homework folder, take-home folder')).toBe('homework folder, take-home folder')
    expect(detailOf('Lights out')).toBeNull()
  })
  it('clock times without am/pm', () => {
    expect(clockLabel('20:30')).toBe('8:30')
    expect(clockLabel('07:15')).toBe('7:15')
    expect(clockLabel(null)).toBeNull()
  })
})
