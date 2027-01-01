// Development only: an invented weekend and an invented school break.
import type { TimelineItem } from '@/types/timeline'
import type { ChangeOp } from '@/lib/canvas/changeCard'
import { daysOf, type SavedDay, type Stretch } from '@/lib/today/stretch'
import { sampleOriginal } from './sampleActions'

type Step = { say: string; ops: Omit<ChangeOp, 'key'>[] }
const on = (ymd: string, h: number, m = 0) => { const [y, mo, d] = ymd.split('-').map(Number); return new Date(y, mo - 1, d, h, m) }
const item = (over: Partial<TimelineItem> & Pick<TimelineItem, 'id' | 'type' | 'title'>) => ({ startTime: null, endTime: null, completed: false, ...sampleOriginal(over.id, over.title), ...over }) as TimelineItem
const cat = (ymd: string) => item({ id: 'routine-r0', type: 'routine', title: 'Feed the cat', startTime: on(ymd, 7), originalRoutine: { id: 'r0' } as TimelineItem['originalRoutine'] })
const filled = (s: Stretch, days: Record<string, Partial<SavedDay>>): SavedDay[] => daysOf(s).map((ymd) => ({ ymd, todo: [], allDay: [], ...days[ymd], items: [cat(ymd), ...(days[ymd]?.items ?? [])] }))

const weekend: Stretch = { from: '2027-02-12', to: '2027-02-14' }
const weekendDays = filled(weekend, {
  '2027-02-12': { dinner: 'Pizza', items: [item({ id: 'event-g1', type: 'event', title: 'Staff meeting', startTime: on('2027-02-12', 10), endTime: on('2027-02-12', 11) }), item({ id: 'event-g2', type: 'event', title: 'Robin and Ana visit', startTime: on('2027-02-12', 18), endTime: on('2027-02-12', 20) })] },
  '2027-02-13': { todo: [item({ id: 'task-t1', type: 'task', title: 'Return the library books' })], items: [item({ id: 'event-g3', type: 'event', title: 'Haircut', location: 'Main Street', startTime: on('2027-02-13', 9), endTime: on('2027-02-13', 9, 45) })] },
  '2027-02-14': { allDay: [{ id: 'event-g9', title: 'Valentine’s Day' }], items: [item({ id: 'event-g4', type: 'event', title: 'Call with Grandma', startTime: on('2027-02-14', 19), endTime: on('2027-02-14', 19, 30) })] },
})
const skate = { op: 'add', title: 'Skating', date: '2027-02-13', time: '10:30', minutes: 90 } as const
const walk = { op: 'add', title: 'Walk in the woods', date: '2027-02-14', time: '11:00', minutes: 120 } as const
const call = { op: 'event_move', title: 'Call with Grandma', eventId: 'g4', date: '2027-02-13', time: '16:00' } as const
const weekendSteps: Step[] = [
  { say: 'Skating is Saturday at 10:30, after the haircut.', ops: [skate] },
  { say: 'I put a walk in the woods on Sunday at 11:00, when nothing else is on.', ops: [skate, walk] },
  { say: 'Grandma’s call moves to Saturday at 4:00, so Sunday night is free. Anything else, or shall we leave the rest open?', ops: [skate, walk, call] },
]

const trip: Stretch = { from: '2027-02-12', to: '2027-02-20' }
const tripDays = filled(trip, {
  '2027-02-12': weekendDays[0], '2027-02-13': weekendDays[1], '2027-02-14': weekendDays[2],
  '2027-02-15': { allDay: [{ id: 'event-h', title: 'No school' }], items: [] },
  '2027-02-17': { items: [item({ id: 'event-g5', type: 'event', title: 'Dentist', startTime: on('2027-02-17', 10), endTime: on('2027-02-17', 11) })] },
})
const cabin = { op: 'add', title: 'Lake cabin', date: '2027-02-15', endsOn: '2027-02-18' } as const
const dentist = { op: 'event_move', title: 'Dentist', eventId: 'g5', date: '2027-02-19', time: '10:00' } as const
const tripSteps: Step[] = [
  { say: 'The cabin is on Monday through Thursday. The dentist is in the middle of it; want me to move it to Friday?', ops: [cabin] },
  { say: 'The dentist is Friday at 10:00 now. Who feeds the cat while you’re away?', ops: [cabin, dentist] },
  { say: 'I added asking Robin on Saturday, and packing on Sunday.', ops: [cabin, dentist, { op: 'add', title: 'Ask Robin to feed the cat', date: '2027-02-13' }, { op: 'add', title: 'Pack for the cabin', date: '2027-02-14', time: '15:00', minutes: 60 }] },
]

export const sampleStretch = { weekend: { several: { stretch: weekend, saved: weekendDays }, steps: weekendSteps }, trip: { several: { stretch: trip, saved: tripDays }, steps: tripSteps } }
