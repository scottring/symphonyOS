// Dev only: /kid-preview?scene=… — a kid's tablet with fixed routines and a
// fixed clock, no reads or writes, for design review screenshots. Scenes:
// kaleb-night (Thursday, a shower night, 7:52pm), kaleb-morning (Friday
// 7:04am), ella-night, ella-morning (Feed Jax joins her list at 7:00),
// closeup (one step big), done (every step ticked), kaleb-sat (a weekend:
// no school morning), kaleb-checklist (his checklist: day things, then the
// night ones, which are the same steps as in going to sleep), kaleb-dry
// (Friday morning, his checklist with "Dry or wet?" not answered yet; add
// &mark=dry or &mark=wet for an answer), dry-closeup (that step big),
// lights, exit (the grown-ups' way out).
//
// The steps are Scott's (2026-12-10): shower nights Tuesday, Thursday and
// Saturday; Kaleb pees and checks the bed padding before reading, and after
// reading pees again and puts the pee alarm on.

import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { buildKidRoutines, type NightMark } from '@/lib/kids/kidPanelModel'
import type { KidRow, MemberDayModel } from '@/lib/wall/kidDayModel'
import type { KidRoomLights } from '@/hooks/useKidRoomLights'
import { KidPanelView } from './KidPanelView'

const KALEB = { id: 'preview-kaleb', name: 'Kaleb', color: 'orange' }
const ELLA = { id: 'preview-ella', name: 'Ella', color: 'blue' }
const k = [KALEB.id]
const r = (id: string, title: string, time: string | null, done = false, by?: string[]): KidRow => ({ entityType: 'routine', id, title, done, timeOfDay: time, target: null, ...(by ? { by } : {}) })
const empty: MemberDayModel = { needed: [], reading: null, school: null, homework: [], papers: [], notices: [], collections: [], bands: { morning: [], afternoon: [], evening: [], anytime: [] }, isEmpty: false }

/** `done` ticks the first n steps (of the whole list, before Kaleb's are left out for Ella). */
function day(opts: { school: boolean; done: { wake: number; sleep: number } }): MemberDayModel {
  const tick = <T extends KidRow>(rows: T[], n: number) => rows.map((x, i) => ({ ...x, done: i < n }))
  const morning = [
    r('off', 'Pull-up off and underwear on', null, false, k), r('dress', 'Get dressed', null), r('hamper', 'Dirty clothes in the hamper', null),
    r('bed', 'Make bed and straighten room', null), r('teeth', 'Brush teeth', null), r('trash', 'Pull-up in the downstairs trash', null, false, k),
    r('eat', 'Eat breakfast', '07:00'), r('place', 'Clean up your place, dishes away', '07:10'),
    r('bag', 'Bag packed: homework folder, take-home folder, stocked pencil pouch, today’s forms', '07:15'), r('shoes', 'Shoes and jacket on', '07:18'),
  ]
  const night = [
    r('teeth-pm', 'Upstairs, brush teeth', null), r('undress', 'Clothes off, into your hamper', null),
    r('shower', 'Shower: walk there in your towel or robe', null), r('dry', 'Dry off', null), r('pjs', 'Pajamas on', null),
    r('towel', 'Hang your towel on the hook in your room', null), r('pee1', 'Pee before reading', null, false, k), r('pad', 'Check the bed padding', null, false, k),
    r('read', 'In bed for reading', '20:15'), r('pee2', 'Pee again after reading', null, false, k), r('alarm', 'Pee alarm on', null, false, k),
    r('out', 'Lights out', '20:30'),
  ]
  // Kaleb's checklist; its night steps share their names (and ticks) with go-to-sleep.
  const nightDone = tick(night, opts.done.sleep)
  const done = new Set(nightDone.filter((x) => x.done).map((x) => x.title))
  const list = [
    r('c-night', 'Dry or wet?', null, false, k),
    r('c-water', 'Drink water: most in the morning and at lunch, less after dinner', null, true, k),
    r('c-home', 'Pee every time you get home, and don’t hold it at school', null, true, k),
    r('c-soda', 'No soda or fizzy drinks', null, false, k), r('c-poop', 'Poop every day', null, false, k),
    ...['Pee before reading', 'Pee again after reading', 'Check the bed padding', 'Pee alarm on']
      .map((t, i) => r(`c-night${i}`, t, null, done.has(t), k)),
  ]
  return {
    ...empty,
    collections: [
      ...(opts.school ? [{ id: 'morning', title: 'School morning', timeOfDay: '06:45', rows: tick(morning, opts.done.wake) }] : []),
      { id: 'home', title: 'Home from school', timeOfDay: '17:45', rows: [r('folder', 'Empty take-home folder', null)] },
      { id: 'bedtime', title: 'Kids Bedtime routine', timeOfDay: '19:30', rows: nightDone },
      { id: 'checklist', title: 'Dry-night checklist', timeOfDay: null, rows: list },
    ],
    bands: { morning: [r('jax', 'Jax’s breakfast', '07:00', false, [ELLA.id])], afternoon: [], evening: [], anytime: [] },
  }
}

const previewLights: KidRoomLights = {
  quiet: false,
  change: () => undefined,
  lights: [
    { id: 'light.kaleb_1', name: 'Kaleb 1', on: true, unavailable: false, brightness: 60, rgb: [255, 196, 120], dims: true, colors: true, whites: true, reportedAt: new Date() },
    { id: 'light.kaleb_2', name: 'Kaleb 2', on: false, unavailable: false, brightness: null, rgb: null, dims: true, colors: true, whites: true, reportedAt: new Date() },
  ],
}

export default function KidKioskPreviewRoute() {
  const [q] = useSearchParams()
  const scene = q.get('scene') ?? 'kaleb-night'
  const markParam = q.get('mark')
  // Answering "Dry or wet?" works in the preview, for trying the buttons.
  const [night, setNight] = useState<NightMark | null>(markParam === 'dry' || markParam === 'wet' ? markParam : null)
  const view = useMemo(() => {
    const thuNight = new Date(2026, 11, 10, 19, 52)
    const friMorning = new Date(2026, 11, 11, 7, 4)
    if (scene === 'kaleb-morning') return { member: KALEB, model: day({ school: true, done: { wake: 4, sleep: 0 } }), now: friMorning }
    if (scene === 'ella-morning') return { member: ELLA, model: day({ school: true, done: { wake: 5, sleep: 0 } }), now: friMorning }
    if (scene === 'ella-night') return { member: ELLA, model: day({ school: true, done: { wake: 10, sleep: 3 } }), now: thuNight }
    if (scene === 'done') return { member: KALEB, model: day({ school: true, done: { wake: 10, sleep: 12 } }), now: new Date(2026, 11, 10, 20, 31) }
    if (scene === 'kaleb-checklist') return { member: KALEB, model: day({ school: true, done: { wake: 10, sleep: 7 } }), now: new Date(2026, 11, 10, 20, 5) }
    if (scene === 'kaleb-dry' || scene === 'dry-closeup') return { member: KALEB, model: day({ school: true, done: { wake: 2, sleep: 12 } }), now: new Date(2026, 11, 11, 6, 52) }
    if (scene === 'kaleb-sat') return { member: KALEB, model: day({ school: false, done: { wake: 0, sleep: 0 } }), now: new Date(2026, 11, 12, 9, 30) }
    return { member: KALEB, model: day({ school: true, done: { wake: 10, sleep: 6 } }), now: thuNight }
  }, [scene])
  const routines = buildKidRoutines(view.model, view.member.id, view.now, { nightMark: night })
  const closeUp = scene === 'closeup' ? routines.sleep?.steps.find((s) => !s.done)?.key ?? null
    : scene === 'dry-closeup' ? routines.check?.steps.find((s) => s.night)?.key ?? null : null
  return (
    <KidPanelView
      key={scene}
      member={view.member}
      routines={routines}
      now={view.now}
      onToggle={() => undefined}
      onNight={(_, mark) => setNight(mark)}
      initialSheet={scene === 'exit' ? 'grownups' : scene === 'lights' ? 'lights' : null}
      initialCloseUp={closeUp}
      initialPick={scene === 'kaleb-checklist' || scene === 'kaleb-dry' || scene === 'dry-closeup' ? 'check' : null}
      exit={{ note: 'This unpairs the tablet and goes to the sign-in screen. Pair it again any time in Settings → Displays.', onExit: () => undefined }}
      lights={{ room: previewLights }}
    />
  )
}
