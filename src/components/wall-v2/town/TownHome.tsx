import { FamilyPlan } from './FamilyPlan'
import { localYmd } from '@/lib/cadence/config'
import { isMeal, planTime, calendarSlot } from '@/lib/wall/activity/kitchenDay'
// Family responsibilities beside the calendar. Town opens the full map.
// Household completion and undo stay in the existing task controls.
import { FamilyBoard } from './FamilyBoard'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { BatteryCharging, CookingPot, WashingMachine, Wind, Briefcase, ChevronRight, Flame, GraduationCap, HeartPulse, House, Landmark, Palette, Plane, ShoppingBag, TramFront, Trees, Users, type LucideIcon } from 'lucide-react'
import type { FamilyMember } from '@/types/family'
import { type Box, type TownBuilding } from '@/lib/town/places'
import { useTown } from '@/hooks/useTown'
import { inBuilding, isHot, type TownNote } from '@/lib/town/townNotes'
import { schoolTodo, type SchoolTodo } from '@/lib/wall/school/schoolTodo'
import type { KioskHomeV1Props } from '../activity/kioskHomeTypes'
import { sameSchoolThing } from '@/lib/wall/school/schoolAhead'
import { type CalendarAllDay, type CalendarRow, type ComingDay } from '@/lib/wall/activity/overview'
import { dayCards } from '../activity/WallPicture'

const first = (m: Pick<FamilyMember, 'name'>) => m.name.split(' ')[0]

/** The picture: the town's own 1200 × 800 at 1290 wide, 70 down, on 1290 × 940,
 *  hung DROP lower so less lawn shows in front; the sky
 *  above it is painted on (kiosk-house.css, .th-town). */
const DROP = 70
const PIC = { w: 1290, h: 940, k: 1290 / 1200, top: 70 + DROP }
const on = ([x, y, w, h]: Box): Box => [x * PIC.k, y * PIC.k + PIC.top, w * PIC.k, h * PIC.k]
const px = (n: number) => `calc(${Math.round(n * 10) / 10} * var(--p))`
const boxCss = ([x, y, w, h]: Box): CSSProperties => ({ left: px(x), top: px(y), width: px(w), height: px(h) })

/** Each building's mark, the same as the apps': the name shows while a finger
 *  is on it (icons, with the full names on hover). */
const ICON: Record<string, LucideIcon> = { station: TramFront, friends: Users, school: GraduationCap, clinic: HeartPulse, bank: Landmark, park: Trees, creative: Palette, home: House, stacks: Briefcase, shops: ShoppingBag }

/** Where each sign sits, in the picture's own units: over its roof. */
const SIGN: Record<string, [number, number]> = { station: [150, 216], friends: [477, 196], school: [717, 168], bank: [1032, 196], clinic: [1010, 360], park: [235, 372], creative: [796, 612], home: [598, 394], stacks: [1050, 498], shops: [182, 500] }

function sign(b: TownBuilding, notes: TownNote[], due: number, bad: boolean, dinner: string | null, todo: number): { text: string | null; hot: boolean; badge: string | null } {
  if (b.id === 'school') return due ? { text: `${due} to do`, hot: true, badge: String(due) } : bad ? { text: 'No digest', hot: true, badge: '!' } : { text: 'All done', hot: false, badge: null }
  const mine = inBuilding(notes, b.id).filter(isHot)
  const today = mine.filter((n) => n.when === 'today').length
  if (today) return { text: `${today} today`, hot: true, badge: String(today) }
  // The day's to-dos with no time live in the House now.
  if (b.id === 'home' && todo) return { text: `${todo} to do`, hot: true, badge: String(todo) }
  if (mine.length) return { text: `${mine.length} in 7 days`, hot: true, badge: String(mine.length) }
  return { text: b.id === 'home' ? dinner : null, hot: false, badge: null }
}

/** The digest's own asks for today, at most; the School page has them all. */
const DIGEST_ROWS = 2
/** The school runs to eighth grade, and the digest passes on its notes too. */
const OLDER_KIDS = /\bmiddle school only\b/i

/** What School still wants today: dated within a week, undated, or late and not
 *  ticked. What the digest asks for today comes last: it has no task to tick. */
export function schoolDue(rows: SchoolTodo[], p: Pick<KioskHomeV1Props, 'kids' | 'now'>, done: string[] = []): SchoolTodo[] {
  // On a Friday, Monday's is next.
  const reach = p.now.getDay() === 5 ? 3 : p.now.getDay() === 6 ? 2 : 1
  const monday = new Date(p.now.getFullYear(), p.now.getMonth(), p.now.getDate() + reach).toLocaleDateString('en-US', { weekday: 'long' })
  const handedIn = [...done, ...p.kids.flatMap((k) => (k.papers ?? []).filter((x) => x.done).map((x) => x.title))]
  let asked = 0
  return rows.filter((r) => {
    if (r.group === 'Coming up') {
      if (!r.dueOn) return !r.note || (reach > 1 && r.note === monday)
      const horizon = new Date(p.now.getFullYear(), p.now.getMonth(), p.now.getDate() + 8)
      return r.dueOn < horizon
    }
    if (r.group === 'Also in the digest') return r.note === 'Today' && !OLDER_KIDS.test(r.title) && !handedIn.some((t) => sameSchoolThing(t, r.title)) && ++asked <= DIGEST_ROWS
    return true
  })
}

/** A row of the calendar; dinner and out the door bring their own tap. */
type CalRow = CalendarRow & { onTap?: () => void; dinner?: boolean; plan?: boolean }

const HOUR = 3_600_000
/** "6:42" from the clock, as the wall says it. */
const hm = (d: Date) => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`
/** "7:20" → minutes after midnight, read as written. */
const hmMin = (t: string) => { const [h, m] = t.split(':').map(Number); return (h || 0) * 60 + (m || 0) }

/** What fits, whole rows only: what's over goes first, earliest first, then
 *  the day's end, never dinner. */
function fitRows(all: CalRow[], fit: { earlier: number; cut: number }) {
  const early = new Set(all.filter((r) => r.past).slice(0, fit.earlier).map((r) => r.key))
  const rest = all.filter((r) => !early.has(r.key))
  const cut: CalRow[] = []
  for (let i = rest.length - 1; i >= 0 && cut.length < fit.cut; i--) if (!rest[i].dinner) cut.push(rest[i])
  return { shown: rest.filter((r) => !cut.includes(r)), earlier: early.size, cut, past: all.filter((r) => r.past).length, cuttable: rest.filter((r) => !r.dinner).length }
}

/** "Coming up": the next days' things, compact, trimmed from the end. */
function Coming({ p, days }: { p: KioskHomeV1Props; days: ComingDay[] }) {
  if (!days.length) return null
  return (
    <section className="th-coming" aria-label="Coming up">
      <h2>Coming up</h2>
      {days.map((d) => (
        <div key={d.date} className="th-cday">
          {p.onOpenDay ? <button type="button" className="th-cday-head" onClick={p.onOpenDay} aria-label={`${d.label}. Open the day`}>{d.label}</button> : <h3 className="th-cday-head">{d.label}</h3>}
          {d.items.map((r) => {
            const open = r.open
            const onOpen = !open ? undefined : open.startsWith('task-') && p.onOpenWork ? () => p.onOpenWork!(open.slice(5)) : () => p.onTapRow(open)
            const words = <b>{r.title}</b>
            return (
              <div key={r.key} className="th-crow">
                <span className="th-time">{r.time}</span>
                {onOpen ? <button type="button" className="th-words" onClick={onOpen}>{words}</button> : <span className="th-words">{words}</span>}
                <Dots ids={r.owners} members={p.members} />
              </div>
            )
          })}
        </div>
      ))}
    </section>
  )
}

/** The first `n` rows of the days, whole rows, empty days dropped. */
const firstRows = (days: ComingDay[], n: number): ComingDay[] => {
  let left = n
  return days.map((d) => { const items = d.items.slice(0, Math.max(0, left)); left -= items.length; return { ...d, items } }).filter((d) => d.items.length)
}

function Dots({ ids, members }: { ids: string[]; members: FamilyMember[] }) {
  const who = ids.map((id) => members.find((m) => m.id === id)).filter((m): m is FamilyMember => !!m)
  if (!who.length) return null
  return (
    <span className="th-ppl" role="img" aria-label={who.map(first).join(' and ')}>
      {who.map((m) => <span key={m.id} className="th-who" style={{ background: m.color || undefined }}>{(m.initials || m.name).slice(0, 1)}</span>)}
    </span>
  )
}

/** The row's edge: its one person's colour, or the family's. */
const edge = (owners: string[], members: FamilyMember[]): CSSProperties | undefined => {
  const c = owners.length === 1 ? members.find((m) => m.id === owners[0])?.color : null
  return c ? ({ '--c': c } as CSSProperties) : undefined
}

function DayCalendar({ p, night, allDay, all, fit }: { p: KioskHomeV1Props; night: boolean; allDay: CalendarAllDay[]; all: CalRow[]; fit: { earlier: number; cut: number } }) {
  const { shown, earlier, cut } = fitRows(all, fit)
  const title = night ? 'Tomorrow' : 'Today'
  const weekday = new Date(p.now.getFullYear(), p.now.getMonth(), p.now.getDate() + (night ? 1 : 0)).toLocaleDateString('en-US', { weekday: 'long' })
  // The now line sits after what has started; none on tomorrow's.
  const t0 = p.now.getTime()
  const nowAt = night || !shown.length ? -1 : (() => { const i = shown.findIndex((r) => r.at > t0); return i === -1 ? shown.length : i })()
  const late = cut.length > 0 && !night && cut.every((r) => new Date(r.at).getHours() >= 17) ? 'tonight' : 'later'
  const foot = [earlier ? `${earlier} earlier` : null, cut.length ? `${cut.length} more ${late}` : null].filter(Boolean).join(' · ')
  const head = <><h2>{title}</h2><span>{weekday}</span></>
  return (
    <section className="th-cal" aria-label={title}>
      {p.onOpenDay
        ? <button type="button" className="th-cal-head" onClick={p.onOpenDay} aria-label={`${title}, ${weekday}. Open the day`}>{head}</button>
        : <div className="th-cal-head">{head}</div>}
      {allDay.length > 0 && (
        <div className="th-allday">
          {allDay.map((a) => <span key={a.key} className="th-chip"><Dots ids={a.owners} members={p.members} />{a.title}</span>)}
        </div>
      )}
      <div className="th-day">
        {shown.map((r, i) => {
          const words = <><b>{r.title}</b>{r.sub && <small>{r.sub}</small>}</>
          const open = r.open
          const onOpen = r.onTap ? r.onTap : !open ? undefined : open.startsWith('task-') && p.onOpenWork ? () => p.onOpenWork!(open.slice(5)) : () => p.onTapRow(open)
          return (
            <div key={r.key} className="th-cal-slot">
              {i === nowAt && <div className="th-now" role="separator" aria-label={`Now ${hm(p.now)}`}>Now {hm(p.now)}</div>}
              <div className={`th-cal-row${r.past ? ' is-past' : ''}${r.dinner ? ' is-dinner' : ''}`}>
                <span className="th-time">{r.time}{r.end && <small>to {r.end}</small>}</span>
                {onOpen
                  ? <button type="button" className="th-words th-edge" style={edge(r.owners, p.members)} onClick={onOpen}>{words}</button>
                  : <span className="th-words th-edge" style={edge(r.owners, p.members)}>{words}</span>}
                {r.plan && r.onTap
                  ? <button type="button" className="th-plan" onClick={r.onTap}>Plan dinner</button>
                  : <Dots ids={r.owners} members={p.members} />}
              </div>
            </div>
          )
        })}
        {nowAt === shown.length && shown.length > 0 && <div className="th-now" role="separator" aria-label={`Now ${hm(p.now)}`}>Now {hm(p.now)}</div>}
        {!shown.length && !allDay.length && <p className="th-quiet">{night ? 'Nothing on the calendar tomorrow.' : 'Nothing on the calendar today.'}</p>}
      </div>
      {foot && (p.onOpenDay
        ? <button type="button" className="th-foot" onClick={p.onOpenDay}>{foot}<ChevronRight aria-hidden="true" /></button>
        : <p className="th-foot">{foot}</p>)}
    </section>
  )
}

const houseIcons = { away: Plane, heater: Flame, washer: WashingMachine, dryer: Wind, dishwasher: CookingPot, ev: BatteryCharging }
/** Home Assistant notices. Only heaters have a control. */
export function HouseAlerts({ alerts }: { alerts: NonNullable<KioskHomeV1Props['homeAlerts']> }) {
  if (!alerts.warnings.length) return null
  return (
    <section className="th-house" aria-label="The house" role="status">
      {alerts.warnings.map((w) => {
        const Mark = houseIcons[w.kind]
        return (
          <div key={w.id} className="th-row th-alert" data-kind={w.kind}>
            <Mark className="th-alert-mark" aria-hidden="true" />
            <span className="th-words"><b>{w.text}</b><small>{w.note}</small></span>
            {w.kind === 'heater' && <button type="button" className="th-off" onClick={() => alerts.turnOff(w.id)}>Turn off</button>}
          </div>
        )
      })}
    </section>
  )
}

export function TownHome({ p, night }: { p: KioskHomeV1Props; night: boolean }) {
  const plan = !night && p.town?.plan?.date === localYmd(p.now) ? p.town.plan : null
  const [tasks, showTasks] = useState(false)
  const [mapOpen, setMapOpen] = useState(false)
  useEffect(() => {
    if (!mapOpen) return
    const timer = window.setTimeout(() => setMapOpen(false), 90_000)
    return () => window.clearTimeout(timer)
  }, [mapOpen])
  const { notes, digest, onOpen, calendar, tomorrowCalendar, todo, done } = p.town!
  const coming = p.town!.coming ?? []
  const comingTotal = coming.reduce((n, d) => n + d.items.length, 0)
  const town = useTown().buildings
  const { lead, dinner } = dayCards(p, night)
  const school = schoolTodo({ kids: p.kids, notes, ahead: p.board?.school ?? [], loose: p.schoolLoose, now: p.now })
  const planned = dinner && dinner.id !== 'no-dinner'
  const lit = new Set(notes.filter(isHot).map((n) => n.place))
  if (planned) lit.add('kitchen')
  if (school.length) lit.add('school')
  const due = schoolDue(school, p, done)
  const owed = due.filter((r) => r.kids.length || r.ids.length).length
  // Each thing once: School's own are School's.
  const ids = new Set(school.flatMap((s) => [...s.ids, ...s.kids.map((k) => k.taskId)]).map((id) => `task-${id}`))
  const inTown = notes.filter((n) => !ids.has(`task-${n.id}`))
  // The day on the clock: what's on the calendar, out the door in the
  // morning (first thing tomorrow at night), and dinner at its time.
  const cal = night ? tomorrowCalendar : calendar
  const t0 = p.now.getTime()
  const dayStart = new Date(p.now.getFullYear(), p.now.getMonth(), p.now.getDate() + (night ? 1 : 0)).getTime()
  let day: CalRow[] = [...cal.timed]
  const put = (r: CalRow) => { const at = day.findIndex((x) => x.at > r.at); day.splice(at === -1 ? day.length : at, 0, r) }
  if (plan) {
    day = day.map(r => {
      const e = calendarSlot(plan, r.title)
      if (!e || !r.end || r.end !== planTime(e.time + e.len)
        || day.filter(other => calendarSlot(plan, other.title) === e).length !== 1) return r
      const start = new Date(p.now)
      const at = start.setHours(Math.floor(e.time / 60), e.time % 60, 0, 0)
      return { ...r, title: e.name.split(/\s+[·–—-]\s+/)[0].trim(), time: planTime(e.time), at, now: at <= t0 && !r.past }
    }).sort((a,b) => a.at - b.at)
  }
  const door = !plan && lead?.id === 'door' ? lead : null
  if (door) {
    const at = dayStart + (p.anchors.morning?.end ?? hmMin(door.time)) * 60_000
    put({ key: 'door', title: door.title, time: door.time, end: null, sub: door.line ?? null, owners: door.owners, open: null, past: !night && at + 10 * 60_000 <= t0, now: false, at, onTap: door.onTap })
  }
  if (dinner && !night) {
    const at = dinner.at ?? dayStart + p.anchors.dinner * 60_000
    // The calendar's own dinner is this same dinner: say it once.
    day = day.filter((r) => r.key !== dinner.id && !(planned && Math.abs(r.at - at) <= HOUR && (/\b(dinner|supper)\b/i.test(r.title) || r.title.trim().toLowerCase() === dinner.title.trim().toLowerCase())))
    put({
      key: 'dinner', title: planned ? dinner.title : 'Dinner', time: planned ? dinner.time : hm(new Date(at)), end: null,
      sub: planned ? (dinner.line && dinner.line !== dinner.title ? dinner.line : null) : 'Nothing planned yet', owners: [], open: null,
      past: at + HOUR <= t0, now: false, at, onTap: dinner.onTap, dinner: true, plan: !planned,
    })
  }
  const meal = plan?.items.find(isMeal)
  if (plan && (meal || planned)) {
    const existing = day.find(r => r.dinner)
    day = day.filter(r => !r.dinner)
    day.push({ key: 'dinner', title: meal?.name.replace(/^Dinner\s*·\s*/i, '') || existing?.title || 'Dinner',
      time: 'Tonight', end: null, sub: 'Dinner', owners: [], open: null, past: false,
      now: false, at: dayStart + 24 * HOUR, onTap: planned ? dinner?.onTap : undefined, dinner: true })
  }
  // Whole rows only: what's over gives way first, then the day's end; the
  // footer counts both.
  const box = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ earlier: 0, cut: 0, coming: 0 })
  const sizeKey = [mapOpen, night, cal.allDay.map((a) => a.key).join(','), comingTotal, coming.map((d) => d.date).join(','), ...day.map((r) => `${r.key}:${r.past}:${r.title}`)].join('|')
  const [sized, setSized] = useState(sizeKey)
  if (sized !== sizeKey) { setSized(sizeKey); setFit({ earlier: 0, cut: 0, coming: 0 }) }
  useLayoutEffect(() => {
    const b = box.current
    if (!b || b.scrollHeight <= b.clientHeight + 2) return
    // Coming up gives rows up first, from its end; then today's calendar.
    if (fit.coming < comingTotal) { setFit({ ...fit, coming: fit.coming + 1 }); return }
    const f = fitRows(day, fit)
    if (f.earlier < f.past) setFit({ ...fit, earlier: fit.earlier + 1 })
    else if (f.cut.length < f.cuttable) setFit({ ...fit, cut: fit.cut + 1 })
  })
  return (
    <div className="th" data-home={night ? 'night' : 'day'}>
      <div className={mapOpen ? 'th-town' : 'th-town th-overview'}>
        <div className="th-notices">
          {p.homeAlerts && <HouseAlerts alerts={p.homeAlerts} />}
          {digest?.bad && <p className="th-bad" role="status">{digest.text}</p>}
        </div>
        {!mapOpen && !tasks && plan?.items.some(x => !x.parallel && !isMeal(x)) ?
          <FamilyPlan day={plan} now={p.now} showTasks={() => showTasks(true)} showTown={() => setMapOpen(true)} />
          : !mapOpen ? <FamilyBoard showPlan={plan?.items.some(x => !x.parallel && !isMeal(x)) ? () => showTasks(false) : undefined} key={JSON.stringify([p.town?.displayScope, p.now.toDateString()])} p={p} school={due} night={night} showTown={() => setMapOpen(true)} /> : (
          <section aria-label="The town">
            <button type="button" className="fb-return" onClick={() => setMapOpen(false)}>{plan && !tasks ? '‹ Our day' : '‹ Responsibilities'}</button>
            {town.flatMap((b) => b.rooms).filter((r) => lit.has(r.id)).map((r) => {
              const b = on(r.light)
              return <span key={r.id} data-lit={r.id} className="th-lit" aria-hidden="true" style={{ ...boxCss(b), backgroundPosition: `${px(-b[0])} ${px(DROP - b[1])}` }} />
            })}
            {town.map((b) => {
              const s = sign(b, inTown, owed, !!digest?.bad, planned ? `Dinner at ${dinner!.time}` : null, todo.length)
              const [x, y] = SIGN[b.id]
              const Mark = ICON[b.id] ?? House
              return (
                <button key={b.id} type="button" className="th-building" style={boxCss(on(b.outline))} onClick={() => onOpen(b.id)} aria-label={`${b.name}${s.text ? `, ${s.text}` : ''}`}>
                  <span className={`th-sign${s.hot ? ' is-hot' : ''}`} style={{ left: px((x - b.outline[0]) * PIC.k), top: px((y - b.outline[1]) * PIC.k) }}>
                    <Mark aria-hidden="true" />
                    {s.badge && <small>{s.badge}</small>}
                    <em className="th-name">{b.name}{s.text && <span>{s.text}</span>}</em>
                  </span>
                </button>
              )
            })}
          </section>
        )}
      </div>
      <div ref={box} className="th-side">
        <DayCalendar p={p} night={night} allDay={cal.allDay} all={day} fit={fit} />
        <Coming p={p} days={firstRows(coming, comingTotal - fit.coming)} />
      </div>
    </div>
  )
}
