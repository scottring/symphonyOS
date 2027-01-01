import { useCallback, useState } from 'react'
import { KidPanelView } from '@/components/kids/KidPanelView'
import { addDays, minutesFor, type KidDay } from '@/lib/kids/kidDay'
import { dealCredits, historyOf, patternsOf, tabletDeals, type KidDeal } from '@/lib/kids/kidDeals'
import { KidDayPlanner } from './KidDayPlanner'
import { DealsDue, KidDayHero, KidDayViews, nowLine } from './KidDayPage'
import { KidDeals } from './KidDeals'
import { KidHistory } from './KidHistory'
import { KidTalk } from './KidTalk'
import { NO_DRAFT } from '@/lib/kids/kidTalk'
import '@/styles/kid-kiosk.css'

/** Development only: the phone (?as=phone), inside the
 *  iPhone app (?as=app) or the tablet, on fixed data. What's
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
  const [view, setView] = useState(q.get('view') ?? 'day')
  const [planning, setPlanning] = useState(false)
  const [state, setState] = useState({ waiting: 0, busy: false })
  const onState = useCallback((waiting: number, busy: boolean) => setState({ waiting, busy }), [])
  const [notes, setNotes] = useState<Record<string, string>>({ '2026-12-28': 'Home from an outing and wound up. Throwing the ball first really helped.' })
  const night = (id: string, d: string, over: Partial<KidDeal> = {}): KidDeal => ({ id, day: d, title: 'Staying up late', promises: ['I use up to 30 minutes of screens.', 'After that, I stay in my bed until morning.'], alwaysOk: 'I can always come get a grown-up if I’m sick, my alarm goes off, or I’m still scared after I try my plan.', worth: 20, earnsFor: addDays(d, 1), agreed: true, outcome: 'did', wordsAt: d, ...over })
  const [deals, setDeals] = useState<KidDeal[]>(q.get('deals') === '0' ? [] : [
    night('n1', '2027-01-02', { agreed: q.get('deals') === 'agreed', outcome: null }), ...(q.get('deals') === 'due' ? [night('n2', '2027-01-01', { title: 'Going out', outcome: null })] : []),
    night('n3', '2026-12-31'), night('n4', '2026-12-26', { outcome: 'help' }), night('n5', '2026-12-19'), night('n6', '2026-12-22', { title: 'Friends over', outcome: 'not' }),
  ])
  const past = [3, 4, 5].map((n): KidDay => ({ day: addDays('2027-01-02', -n), earnsFor: addDays('2027-01-02', -n), tomorrow: '', marks: { a: 20, b: 20, c: n === 4 ? 10 : 0 }, blocks: [{ id: 'a', start: '09:00', what: 'Outside time', goal: '', earns: true }, { id: 'b', start: '10:00', what: 'Reading', goal: '', earns: true }, { id: 'c', start: '11:00', what: 'Help and tidy up', goal: '', earns: true }] }))
  const patch = (id: string, p: Partial<KidDeal>) => { setDeals((all) => all.map((d) => (d.id === id ? { ...d, ...p } : d))); return Promise.resolve(true) }
  const credits = dealCredits(deals)
  const everyDay = [...(here ? [here] : []), ...past]
  const inApp = q.get('as') === 'app'
  if (q.get('as') !== 'phone' && !inApp) {
    const routine = (kind: 'wake' | 'sleep' | 'check') => ({ kind, id: kind, title: kind, time: null, doneCount: 0, steps: [] })
    return <KidPanelView member={{ id: 'kid', name: 'Liam', color: 'green' }} now={now} onToggle={() => {}}
      routines={{ wake: routine('wake'), sleep: routine('sleep'), check: q.get('tabs') ? routine('check') : null, showing: 'sleep' }}
      onAgree={(d) => patch(d.id, { agreed: true })}
      day={{ plan: here, today: minutesFor(day, here ? [here] : [], credits), tomorrow: minutesFor(addDays(day, 1), here ? [here] : [], credits), deals: tabletDeals(deals, '2027-01-02') }} />
  }
  const planned = <><DealsDue deals={deals} today="2027-01-02" onClose={(id, outcome) => patch(id, { outcome })} /><KidDayPlanner key={day} name="Liam" room="kroom" today="2027-01-02" now={now} day={day} onDay={setDay} saved={here}
    last={q.get('empty') ? { day: '2027-01-01', earnsFor: '2027-01-01', tomorrow: '', marks: {}, blocks: [{ id: 'x', start: '09:00', what: 'Sledding', goal: '', earns: true }] } : null} elsewhere={(ymd) => minutesFor(ymd, [], credits)}
    onSave={async (d) => { setSaved({ day, ...d }); return true }}
    onMark={async (id, m) => { if (here) { const marks = { ...here.marks }; if (m === null) delete marks[id]; else marks[id] = m; setSaved({ ...here, marks }) } return true }}
    onPlanning={setPlanning} locked={state.busy} /></>
  // Framed as the app's own phone shell frames a page (ShellLayout).
  return <div className={inApp ? 'kd-app' : 'h-screen flex overflow-hidden'}><div className={inApp ? undefined : 'relative flex-1 overflow-auto overflow-x-hidden'} style={inApp ? undefined : { paddingBottom: 'calc(67px + 0.5rem)' }}><div className="kd-page"><KidDayHero name="Liam" room="kroom" line={nowLine(saved, now, state.waiting)}><KidDayViews view={view} onView={setView} /></KidDayHero><div className="kd-body">
    <div className="kd-day" hidden={view !== 'day'}><KidTalk name="Liam" room="kroom" away={planning || view !== 'day'} onState={onState} now={now} saved={{ today: '2027-01-02', days: everyDay, deals }} onSave={async (d) => { const x = d.days['2027-01-02']; if (x) setSaved({ day: '2027-01-02', ...x }); return NO_DRAFT }}
      onAsk={async (t, d) => (/^(yes|looks good)/i.test(t.at(-1)?.content ?? '') ? { reply: 'Sending it.', save: true } : /melting/i.test(t.at(-1)?.content ?? '')
        ? { reply: 'Get low, stay close, and leave the plan alone for now. Talk again once his body is calm.', say_to_child: 'I’m here. You don’t have to talk. Dinner can wait.' }
        : { reply: 'I moved dinner and the game half an hour and kept bed at 8:00. Put it on his tablet?', day: { when: 'today', tomorrow: 'Home all day', blocks: (d.days['2027-01-02'] ?? here)?.blocks.map((b) => ({ ...b, start: b.id === 'c' ? '18:30' : b.id === 'd' ? '19:30' : b.start })) ?? [{ start: '18:00', what: 'Dinner', goal: 'I clear my place.', earns: true }] } })}>{planned}</KidTalk></div>
    {view === 'deals' && <KidDeals name="Liam" today="2027-01-02" deals={deals} onAgree={(d) => patch(d.id, { agreed: true })} onClose={(id, outcome) => patch(id, { outcome })} onRemove={async (id) => { setDeals((a) => a.filter((d) => d.id !== id)); return true }}
      onSave={async (d) => { setDeals((a) => [{ ...d, id: d.id ?? `s${a.length}`, agreed: false, outcome: null, wordsAt: '' }, ...a.filter((x) => x.id !== d.id)]); return true }}
      onTalk={async () => ({ reply: 'Here it is. I kept coming to get you when he’s still scared as always OK.', title: 'New Year’s Eve', promises: ['I use up to 30 minutes of screens.', 'After midnight, I stay in my bed until morning.'], always_ok: 'I can always come get a grown-up if I’m sick, my alarm goes off, or I’m still scared after I try my plan.', worth: 20, when: 'today', minutes_for: 'day_after' })} />}
    {view === 'history' && <KidHistory name="Liam" today="2027-01-02" history={historyOf(everyDay, deals, notes, '2027-01-02')} patterns={patternsOf(everyDay, deals)} onNote={async (d, n) => { setNotes((x) => ({ ...x, [d]: n })); return true }} />}
    </div></div></div></div>
}
