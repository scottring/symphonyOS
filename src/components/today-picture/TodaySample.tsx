import { useState } from 'react'
import type { TimelineItem } from '@/types/timeline'
import type { FamilyMember } from '@/types/family'
import { DayPrepCard } from './DayPrepCard'
import { CardActions } from './CardActions'
import { SampleActions, sampleOriginal, samplePrep } from './sampleActions'
import { TodayPicture } from './TodayPicture'

const members = ['Alex', 'Sam', 'Liam', 'Mia'].map((name, i) => ({
  name, id: name, color: ['teal', 'blue', 'green', 'pink'][i],
})) as FamilyMember[]

/** Development only. All actions stay here, including checkmarks and details. */
export default function TodaySample() {
  const [date, setDate] = useState(new Date())
  const [done, setDone] = useState<string[]>([])
  const [detail, setDetail] = useState<string>()
  const today = date.toDateString() === new Date().toDateString()
  const at = (h: number, m = 0) => new Date(new Date(date).setHours(h, m, 0, 0))
  function item(id: string, title: string, owners: string[], time?: Date, end?: Date): TimelineItem {
    return { id, title, type: id.startsWith('event') ? 'event' : id.startsWith('routine') ? 'routine' : 'task',
      startTime: time ?? null, endTime: end ?? null, owners, assignedTo: owners[0], completed: done.includes(id), context: 'family', ...sampleOriginal(id, title) } as TimelineItem
  }
  const timed = today ? [
    item('event-1', 'Meet the music teacher', ['Alex', 'Sam'], at(16, 30), at(17)),
    item('event-2', 'Skating lessons', ['Mia'], at(17, 30), at(18, 30)),
    item('routine-1', 'Start the rice', ['Alex'], at(18)),
    item('routine-2', 'Empty the dishwasher', ['Liam', 'Mia'], at(19)),
  ] : []
  const todo = today ? [
    item('task-3', 'Return the library books', []),
    item('task-4', 'Practice guitar', ['Alex']),
    item('task-5', 'Pack lunches for tomorrow', ['Sam']),
    item('task-6', 'Call the dentist about Tuesday', ['Alex']),
    item('task-7', 'Send the club newsletter draft', ['Alex']),
    ...([['late-1', 'Answer the piano teacher about spring lessons', 1, true], ['late-2', 'Return the borrowed cake stand', 2], ['late-3', 'Take the coats to the cleaner', 4],
      ['late-4', 'Look at the camp forms together', 6, true], ['late-5', 'Order new skate laces', 9], ['late-6', 'Thank-you note for the coach', 11]] as const).map(([id, title, ago, due]) => {
      const was = new Date(at(0).getTime() - ago * 86_400_000), i = item(id, title, ['Alex'])
      return { ...i, originalTask: { ...i.originalTask, id, title, completed: i.completed, ...(due ? { dueOn: was } : { scheduledFor: was }) } } as TimelineItem
    }),
  ] : []
  return <SampleActions members={members}>
    <div style={{ textAlign: 'center', fontSize: 13, background: '#173d42', color: 'white', padding: 4 }}>Preview · Sample data</div>
    <TodayPicture sample userId="sample-web" members={members} meId="Alex" viewedDate={date} isToday={today} now={at(7)}
      specials={today ? [{ eventId: 'event-3', who: 'Mia', special: 'Music' }] : []} otherAllDay={[]}
      dinner={{ title: 'Pasta with Garlic Bread', href: '/today-preview' }} dayItems={timed} todo={todo}
      comingUp={today ? [{ id: 'task-3', title: 'Library books due', when: new Date(at(9).getTime() + 86_400_000), isAllDay: true }] : []}
      sentence={null} prep={today && <DayPrepCard prep={samplePrep} actions={{ userId: 'sample', ymd: 'sample', items: [...timed, ...todo], onOpen: setDetail, onTalk: () => { location.href = '/live-day-preview' }, onAdd: async () => true }} />}
      peopleOf={i => members.filter(m => i.owners?.includes(m.id))}
      actionsFor={i => <CardActions item={i} people={i.owners ?? []} day={date} onOpen={setDetail} />}
      onTalkThrough={() => { location.href = '/live-day-preview' }}
      onDateChange={d => { setDetail(undefined); setDate(d) }} onSelect={setDetail} onOpenTask={setDetail}
      onToggleDone={i => setDone(ids => ids.includes(i.id) ? ids.filter(id => id !== i.id) : [...ids, i.id])} />
    {detail && <dialog open style={{ position: 'fixed', top: '25%', zIndex: 20, padding: 28, background: 'white', margin: 'auto', borderRadius: 16 }}>
      <h2>{[...todo, ...timed].find(i => i.id === detail)?.title}</h2>
      <button type="button" onClick={() => setDetail(undefined)}>Close</button>
    </dialog>}
  </SampleActions>
}
