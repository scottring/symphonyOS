import { useMemo, useRef, useState } from 'react'
import type { TimelineItem } from '@/types/timeline'
import type { ChatMessage } from '@/types/chat'
import type { ChangeOp, ChangeSet } from '@/lib/canvas/changeCard'
import type { LiveKidDay } from '@/lib/today/liveKids'
import type { KidDay } from '@/lib/kids/kidDay'
import { samplePrep } from './sampleActions'
import { CanvasActivityProvider, useCanvasActivity } from '@/contexts/CanvasActivityContext'
import type { MagicInput } from './useMagicDay'
import type { FamilyMember } from '@/types/family'
import { CardActions } from './CardActions'
import { SampleActions, sampleOriginal } from './sampleActions'
import { LiveDay } from './LiveDay'
import { sampleStretch } from './sampleStretch'
import { ChangeCard } from '@/components/canvas/ChangeCard'

const day = new Date(2027, 0, 5), YMD = '2027-01-05'
const at = (h: number, m = 0) => new Date(2027, 0, 5, h, m)
const item = (over: Partial<TimelineItem> & Pick<TimelineItem, 'id' | 'type' | 'title'>) => ({ startTime: null, endTime: null, completed: false, ...sampleOriginal(over.id, over.title), ...over }) as TimelineItem
const items = [
  item({ id: 'routine-r0', type: 'routine', title: 'Feed the cat', startTime: at(7), originalRoutine: { id: 'r0' } as TimelineItem['originalRoutine'] }),
  item({ id: 'event-g1', type: 'event', title: 'Boxing', startTime: at(9), endTime: at(10, 15) }),
  item({ id: 'event-g2', type: 'event', title: 'Call with Robin about taxes', location: 'On Teams', startTime: at(14), endTime: at(14, 45), context: 'work' }),
  item({ id: 'event-g3', type: 'event', title: 'Skating lessons', location: 'City rink', startTime: at(17), endTime: at(18), assignedTo: 'Mia' }),
  item({ id: 'routine-r1', type: 'routine', title: 'Leave for school pickup', startTime: at(17, 15), assignedTo: 'Mia', originalRoutine: { id: 'r1' } as TimelineItem['originalRoutine'] }),
]
const todo = [item({ id: 'task-t1', type: 'task', title: 'Return the library books' }), item({ id: 'task-t2', type: 'task', title: 'Talk with Robin about the spring camp forms, then answer the office' }), item({ id: 'task-t3', type: 'task', title: 'Order new skate laces', completed: true })]
const pickup = { op: 'routine_move', title: 'Leave for school pickup', routineId: 'r1', date: YMD, toDate: YMD, time: '16:15' } as const
const guitar = (time: string) => ({ op: 'add', title: 'Guitar', date: YMD, time, minutes: 60 }) as const
// Liam's day, and what talking changes in it.
const liamBlocks = [['b0', '13:00', 'Build something', 'I put it away after.'], ['b9', '14:00', 'Outside time', 'I come in when it’s time.'], ['b1', '15:30', 'Snack and quiet time', 'I can just be home.'], ['b2', '16:00', 'Reading', 'I pick a book and read.'], ['b3', '17:00', 'Play outside', 'When it’s time to stop, I finish and come in.'], ['b8', '17:45', 'Screen time', 'I use the minutes I earned.'], ['b4', '18:30', 'Dinner', 'I use my regular voice and clear my place.'], ['b5', '20:00', 'Bed', '']]
  .map(([id, start, what, goal]) => ({ id, start, what, goal, earns: !['b1', 'b8', 'b5'].includes(id) }))
const liam: LiveKidDay = { id: 'liam', name: 'Liam', room: 'kroom', plan: { day: YMD, blocks: liamBlocks, tomorrow: '', earnsFor: YMD, marks: { b0: 20 } } }
const liamPlan = (blocks: typeof liamBlocks): Omit<ChangeOp, 'key'> => ({ op: 'kid_day', title: 'Liam’s day, today', kid: { kind: 'day', kidId: 'liam', kidName: 'Liam', owner: 'o', day: YMD, planWas: liam.plan!, plan: { ...liam.plan!, blocks: [...blocks].sort((a, b) => a.start.localeCompare(b.start)) } } })
const later = liamBlocks.map((b) => (b.id === 'b4' ? { ...b, start: '19:00' } : b))
const friend = [...later.filter((b) => b.id !== 'b2'), { id: 'b6', start: '16:00', what: 'Build something with Ana', goal: 'I take turns and let Ana choose too.', earns: true }, { id: 'b7', start: '16:45', what: 'Quiet break', goal: 'I take a few minutes on my own.', earns: true }]
// Liam and Mia out with friends: the same afternoon, mostly.
const mia: LiveKidDay = { id: 'mia', name: 'Mia', room: 'eroom' }
const visits = [['v1', '12:30', 'Lunch and play at Ana’s', 'I take turns, and ask for a break if I need one.'], ['v2', '14:30', 'Go to Ben’s', 'I say thank you and get my coat on when it’s time.'], ['v3', '14:45', 'Play at Ben’s', 'I share, take turns, and stop when it’s time to go.'], ['b1', '16:30', 'Home and calm time', 'I take a few quiet minutes.'], ['v5', '16:45', 'Shower, clean clothes', 'I shower and put on clean clothes.'], ['v6', '17:15', 'Screens, up to 30 minutes', 'When time is up, I save and turn it off myself.'], ['b4', '18:00', 'Dinner', 'I come when I’m called.'], ['v7', '19:00', 'Read together', 'I pick a book.'], ['v8', '20:00', 'Bed', 'I stay in bed and rest.']]
  .map(([id, start, what, goal]) => ({ id, start, what, goal, earns: false }))
const miaPlan: Omit<ChangeOp, 'key'> = { op: 'kid_day', title: 'Mia’s day, today', kid: { kind: 'day', kidId: 'mia', kidName: 'Mia', owner: 'o', day: YMD, plan: { blocks: visits, tomorrow: '', earnsFor: YMD, marks: {} } } }
const kidSteps: typeof steps = [
  { say: 'Dinner is 7:00 for both of you. Liam’s bedtime stays at 8:00.', ops: [{ op: 'add', title: 'Dinner', date: YMD, time: '19:00', minutes: 45 }, liamPlan(later)] },
  { say: 'Ana’s visit is in. They build first, then Liam gets a short break before outside.', ops: [{ op: 'add', title: 'Dinner', date: YMD, time: '19:00', minutes: 45 }, liamPlan(friend), { op: 'kid_note', title: 'A note about Liam’s day', kid: { kind: 'note', kidId: 'liam', kidName: 'Liam', owner: 'o', day: YMD, note: 'Ana here: a break after 45 minutes helps.' } }] },
  { say: 'Sit near him and keep your voice low. Everything else can wait.\n\nSay to Liam: I’m right here. Nothing is wrong. Let’s take three slow breaths.', ops: [{ op: 'add', title: 'Dinner', date: YMD, time: '19:00', minutes: 45 }, liamPlan(friend)] },
  { say: 'Both afternoons are redrawn. I guessed they’re home at 4:30.', ops: [liamPlan(visits), miaPlan] },
]
const steps: { say: string; ops: Omit<ChangeOp, 'key'>[] }[] = [
  { say: 'That works. Pickup moves to 4:15, and you’re at the rink before 5:00. The rink’s page: https://example.com/rink/skating-lessons/winter-schedule/beginners-and-families', ops: [pickup] },
  { say: 'Your morning is open after boxing, so I put it at 11:00.', ops: [pickup, guitar('11:00')] },
  { say: 'Moved to 12:45. You finish 15 minutes before the call.', ops: [pickup, guitar('12:45')] },
  { say: 'The call is at 3:00 now, and the books have a time.', ops: [pickup, guitar('12:45'), { op: 'event_move', title: 'Call with Robin about taxes', eventId: 'g2', date: YMD, time: '15:00' }, { op: 'place', title: 'Return the library books', taskId: 't1', date: YMD, time: '10:45' }] },
]

// /live-day-preview?family&walk — a single outing gets two goals, then
// the parent tells Symphony how the first hour went.
const walkItems = [
  item({ id: 'event-walk', type: 'event', title: 'Family walk', startTime: at(8), endTime: at(10), location: 'Riverside Park' }),
  item({ id: 'event-lunch', type: 'event', title: 'Lunch', startTime: at(12), endTime: at(13) }),
]
const walkBlocks: KidDay['blocks'] = [
  { id: 'start', start: '07:30', what: 'Breakfast', goal: 'I get my shoes and water bottle ready.', earns: false },
  { id: 'out', start: '08:00', what: 'Walk to the river', goal: 'I stay close and stop at each crossing.', earns: true },
  { id: 'back', start: '09:00', what: 'Walk home', goal: 'I take turns picking the way home.', earns: true, worth: 40, prize: 'I pick the music at lunch.' },
  { id: 'read', start: '10:00', what: 'Reading', goal: 'I pick a book and settle in.', earns: true },
  { id: 'play', start: '11:00', what: 'Free play', goal: 'Just fun.', earns: false },
  { id: 'watch', start: '17:00', what: 'Screen time', goal: '', earns: false },
]
const walkPlan: KidDay = { day: YMD, blocks: walkBlocks.filter((b) => !b.earns || b.id === 'read'), marks: {}, tomorrow: '', earnsFor: YMD }
const walkStep = (earned: boolean): Omit<ChangeOp, 'key'> => ({
  op: 'kid_day', title: 'Liam’s day', kid: { kind: 'day', kidId: liam.id, kidName: liam.name, owner: 'o', day: YMD,
    planWas: walkPlan, plan: { ...walkPlan, blocks: walkBlocks, marks: earned ? { out: 20 } : {} } },
})
const walkSteps: typeof steps = [
  { say: 'I added a goal for each hour of the walk. Liam can earn up to 20 minutes on the way out and up to 40 on the way home, and then he picks the music.', ops: [walkStep(false)] },
  { say: 'Liam earned 20 minutes on the way out. That gives him screen time from 5:00 to 5:20. The walk home is still open.', ops: [walkStep(true)] },
  { say: 'Turns went well on the walk, so these build on that.\nIdea: He chooses the book and reads on his own until lunch, and it earns 20 minutes.\nIdea: You read one page, he reads the next. With help still earns 10.\nIdea: No reward: a five-minute warning, then he picks where to sit.', ops: [] },
]

const person = (id: string, name: string, color: string, role_label: string, display_order: number) => ({ id, name, color, role_label, display_order, initials: name[0], member_type: 'core', is_full_user: role_label === 'parent' }) as FamilyMember
const sampleMagic: MagicInput = { userId: 'sample', meId: 'me', use: 'unknown', tasks: [], members: [person('ana-p', 'Dana', 'purple', 'parent', 0), person('me', 'You', 'blue', 'parent', 1), person('mia', 'Mia', 'orange', 'family', 2), person('liam', 'Liam', 'teal', 'family', 3)], onAdd: async () => true }
const prepOf: MagicInput['prep'] = { day: samplePrep, actions: { userId: 'sample', ymd: 'sample-live', items, onOpen: () => {}, onTalk: () => {}, onAdd: async () => true } }

type Days = keyof typeof sampleStretch
function Sample({ family, days }: { family: boolean; days?: Days }) {
  const walk = family && window.location.search.includes('walk')
  const timed = walk ? walkItems : items
  const several = days && sampleStretch[days]
  const { setChangeSet } = useCanvasActivity()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [busy, setBusy] = useState(false)
  const [arriving, setArriving] = useState<ChangeSet | null>(null)
  const n = useRef(0)
  const [ticked, setTicked] = useState<string[]>([])
  const [on, setOn] = useState<Record<string, string[]>>({})
  const [marks, setMarks] = useState(walk ? walkPlan.marks : liam.plan!.marks)
  const [own, setOwn] = useState<Record<string, KidDay>>({})
  const save = (id: string): LiveKidDay['save'] => async (p) => { setOwn((o) => ({ ...o, [id]: { day: YMD, ...p } })); return 'saved' }
  const kids: LiveKidDay[] = [
    { ...liam, save: save(liam.id), plan: { ...(own[liam.id] ?? (walk ? walkPlan : liam.plan!)), marks }, mark: async (id, m) => { setMarks(({ [id]: _, ...rest }) => (m === null ? rest : { ...rest, [id]: m })); return true } },
    walk ? { ...mia, plan: { ...walkPlan, blocks: [walkBlocks[0], walkBlocks[4]] } } : { ...mia, save: save(mia.id), ...(own[mia.id] ? { plan: own[mia.id] } : {}) },
  ]
  const add = (role: ChatMessage['role'], content: string) => setMessages((m) => [...m, { id: crypto.randomUUID(), role, content, timestamp: new Date(), ...(role === 'assistant' && !walk ? { sources: [{ id: 'n1', title: 'Skating lessons, winter term' }, { id: 'n2', title: 'Family week' }] } : {}) }])
  return <SampleActions><LiveDay several={several?.several} onRange={family ? undefined : () => {}} kids={family ? kids : undefined} magic={family && !walk ? { ...sampleMagic, prep: prepOf } : walk ? sampleMagic : { ...sampleMagic, members: sampleMagic.members.slice(0, 2), prep: prepOf }} actionsFor={(i) => <CardActions item={i} people={i.assignedTo ? [i.assignedTo] : []} day={day} onOpen={() => {}} />} viewedDate={day} isToday={false} items={timed} todo={todo.map((i) => (ticked.includes(i.id) ? { ...i, completed: !i.completed } : i))} dinner="Soup and grilled cheese" whoOf={(i) => on[i.id] ?? (i.assignedTo ? [i.assignedTo.toLowerCase()] : [])}
    onPeople={(i, ids) => setOn((o) => ({ ...o, [i.id]: ids }))}
    onToggleDone={(i) => setTicked((t) => (t.includes(i.id) ? t.filter((x) => x !== i.id) : [...t, i.id]))}
    onSelect={() => {}} onDateChange={() => {}} onClose={() => {}}
    talk={{ messages, busy, arriving, error: null, fresh: () => setMessages([]), onSourceClick: () => {}, plain: (text, reply) => { add('user', text); setMessages((m) => [...m, { id: crypto.randomUUID(), role: 'assistant', content: reply, timestamp: new Date() }]) }, send: (text) => {
      add('user', text); setBusy(true)
      setTimeout(() => {
        const script = several?.steps ?? (walk ? walkSteps : family ? kidSteps : steps)
        const s = script[n.current++ % script.length]
        const set = { key: `sample-${n.current}`, title: 'Tuesday', ops: s.ops.map((o, i) => ({ ...o, key: `sample-${n.current}-${i}` }) as ChangeOp) }
        // As the real one does: the page moves first, the words come after.
        if (set.ops.length) setArriving(set)
        setTimeout(() => { setArriving(null); if (set.ops.length) setChangeSet(set); add('assistant', s.say); setBusy(false) }, window.location.search.includes('slow') ? 4000 : 300)
      }, 300)
    } }} /></SampleActions>
}

/** Development only: invented people, scripted replies, nothing saved. */
export default function LiveDaySample({ family = false, days }: { family?: boolean; days?: Days }) {
  const snapshot = useMemo(() => ({ tasks: [], goals: [], routines: [] }), [])
  const no = async () => undefined
  // ?family&card: the same draft as the side chat shows it.
  if (window.location.search.includes('card')) return <div className="canvas-strip is-chat" style={{ width: 345, margin: 20 }}><ChangeCard chat today={day} onApprove={() => {}} onDismiss={() => {}} onEdit={() => {}}
    set={{ key: 's', title: 'Out with friends', state: 'proposed', ops: [...kidSteps.at(-1)!.ops, ...kidSteps[1].ops.filter((o) => o.op === 'kid_note'), pickup].map((o, i) => ({ ...o, key: `${i}` }) as ChangeOp) }} /></div>
  return <CanvasActivityProvider snapshot={snapshot} writers={{ deleteTask: no, updateTask: no, deleteGoal: no, updateGoal: no }} refetch={no}
    applyChanges={async () => ({ ok: true, ids: [], undo: async () => true })}><Sample family={family} days={days} /></CanvasActivityProvider>
}
