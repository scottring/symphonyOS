import { useMemo, useRef, useState } from 'react'
import type { TimelineItem } from '@/types/timeline'
import type { ChatMessage } from '@/types/chat'
import type { ChangeOp } from '@/lib/canvas/changeCard'
import { samplePrep } from './sampleActions'
import { CanvasActivityProvider, useCanvasActivity } from '@/contexts/CanvasActivityContext'
import { DayPrepCard } from './DayPrepCard'
import { CardActions } from './CardActions'
import { SampleActions, sampleOriginal } from './sampleActions'
import { LiveDay } from './LiveDay'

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
const todo = [item({ id: 'task-t1', type: 'task', title: 'Return the library books' })]
const pickup = { op: 'routine_move', title: 'Leave for school pickup', routineId: 'r1', date: YMD, toDate: YMD, time: '16:15' } as const
const guitar = (time: string) => ({ op: 'add', title: 'Guitar', date: YMD, time, minutes: 60 }) as const
const steps: { say: string; ops: Omit<ChangeOp, 'key'>[] }[] = [
  { say: 'That works. Pickup moves to 4:15, and you’re at the rink before 5:00. The rink’s page: https://example.com/rink/skating-lessons/winter-schedule/beginners-and-families', ops: [pickup] },
  { say: 'Your morning is open after boxing, so I put it at 11:00.', ops: [pickup, guitar('11:00')] },
  { say: 'Moved to 12:45. You finish 15 minutes before the call.', ops: [pickup, guitar('12:45')] },
  { say: 'The call is at 3:00 now, and the books have a time.', ops: [pickup, guitar('12:45'), { op: 'event_move', title: 'Call with Robin about taxes', eventId: 'g2', date: YMD, time: '15:00' }, { op: 'place', title: 'Return the library books', taskId: 't1', date: YMD, time: '10:45' }] },
]

function Sample() {
  const { setChangeSet } = useCanvasActivity()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [busy, setBusy] = useState(false)
  const n = useRef(0)
  const add = (role: ChatMessage['role'], content: string) => setMessages((m) => [...m, { id: crypto.randomUUID(), role, content, timestamp: new Date(), ...(role === 'assistant' ? { sources: [{ id: 'n1', title: 'Skating lessons, winter term' }, { id: 'n2', title: 'Family week' }] } : {}) }])
  return <SampleActions><LiveDay prep={<DayPrepCard open prep={samplePrep} actions={{ userId: 'sample', ymd: 'sample-live', items, onOpen: () => {}, onTalk: () => {}, onAdd: async () => true }} />} actionsFor={(i) => <CardActions item={i} people={i.assignedTo ? [i.assignedTo] : []} day={day} onOpen={() => {}} />} viewedDate={day} isToday={false} items={items} todo={todo} dinner="Soup and grilled cheese" whoOf={(i) => (i.assignedTo ? [i.assignedTo] : [])}
    onSelect={() => {}} onDateChange={() => {}} onClose={() => {}}
    talk={{ messages, busy, error: null, fresh: () => setMessages([]), onSourceClick: () => {}, send: (text) => {
      add('user', text); setBusy(true)
      setTimeout(() => {
        const s = steps[n.current++ % steps.length]
        setChangeSet({ key: `sample-${n.current}`, title: 'Tuesday', ops: s.ops.map((o, i) => ({ ...o, key: `sample-${n.current}-${i}` }) as ChangeOp) })
        add('assistant', s.say); setBusy(false)
      }, 500)
    } }} /></SampleActions>
}

/** Development only: invented people, scripted replies, nothing saved. */
export default function LiveDaySample() {
  const snapshot = useMemo(() => ({ tasks: [], goals: [], routines: [] }), [])
  const no = async () => undefined
  return <CanvasActivityProvider snapshot={snapshot} writers={{ deleteTask: no, updateTask: no, deleteGoal: no, updateGoal: no }} refetch={no}
    applyChanges={async () => ({ ok: true, ids: [], undo: async () => true })}><Sample /></CanvasActivityProvider>
}
