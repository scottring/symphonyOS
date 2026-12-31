import { useState } from 'react'
import { KidPanelView } from '@/components/kids/KidPanelView'
import { minutesFor, type KidDay } from '@/lib/kids/kidDay'
import { KidDayPlanner, type KidDayPlannerProps } from './KidDayPlanner'
import '@/styles/kid-kiosk.css'

/** Development only: the phone (?as=phone) or the tablet, on fixed data. What's
 *  said here moves everything still to come by 15 minutes; nothing is saved. */
export default function KidDaySample() {
  const q = new URLSearchParams(window.location.search)
  const now = new Date(2027, 0, 2, Number(q.get('h') ?? 17), 20)
  const [day, setDay] = useState('2027-01-02')
  const [saved, setSaved] = useState<KidDay | null>(q.get('empty') ? null : {
    day: '2027-01-02', earnsFor: '2027-01-03', tomorrow: 'Home all day', marks: { a: 20 },
    blocks: [
      { id: 'home', start: '15:30', what: 'Snack and quiet time', goal: 'I can just be home.', earns: false },
      { id: 'a', start: '16:00', what: 'Build something', goal: 'I pick a project and put it away after.', earns: true },
      { id: 'b', start: '17:00', what: 'Throw the ball outside', goal: 'When it’s time to stop, I finish and come in.', earns: true },
      { id: 'c', start: '18:00', what: 'Dinner', goal: 'I use my regular voice and clear my place.', earns: true },
      { id: 'd', start: '19:00', what: 'Game or book, then pajamas', goal: 'I pick something calm and get ready for bed.', earns: true },
      { id: 'e', start: '20:00', what: 'Bed', goal: '', earns: false },
    ],
  })
  const here = saved?.day === day ? saved : null
  if (q.get('as') !== 'phone') {
    const routine = (kind: 'wake' | 'sleep' | 'check') => ({ kind, id: kind, title: kind, time: null, doneCount: 0, steps: [] })
    return <KidPanelView member={{ id: 'kid', name: 'Liam', color: 'green' }} now={now} onToggle={() => {}}
      routines={{ wake: routine('wake'), sleep: routine('sleep'), check: q.get('tabs') ? routine('check') : null, showing: 'sleep' }}
      day={{ plan: here, today: here ? minutesFor(day, [here]) : 40 }} />
  }
  const talk: KidDayPlannerProps['onTalk'] = async (_, d) => ({
    reply: 'Dinner and your game move 15 minutes later. Bed stays at 8.', tomorrow: d.tomorrow, earns_for: 'tomorrow',
    blocks: d.blocks.map((b) => (b.start > '17:20' && b.what !== 'Bed' ? { ...b, start: b.start.replace(':00', ':15') } : b)),
  })
  // Framed as the app's own phone shell frames a page (ShellLayout).
  return <div className="h-screen flex overflow-hidden"><div className="relative flex-1 overflow-auto overflow-x-hidden" style={{ paddingBottom: 'calc(67px + 0.5rem)' }}><div className="kd-page"><h1>Liam’s day</h1><KidDayPlanner key={day} name="Liam" today="2027-01-02" now={now} day={day} onDay={setDay} saved={here}
    last={q.get('empty') ? { day: '2027-01-01', earnsFor: '2027-01-01', tomorrow: '', marks: {}, blocks: [{ id: 'x', start: '09:00', what: 'Sledding', goal: '', earns: true }] } : null} carried={0}
    onSave={async (d) => { setSaved({ day, ...d }); return true }}
    onMark={async (id, m) => { if (here) { const marks = { ...here.marks }; if (m === null) delete marks[id]; else marks[id] = m; setSaved({ ...here, marks }) } return true }}
    onTalk={talk} /></div></div></div>
}
