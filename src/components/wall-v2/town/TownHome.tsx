// The kitchen wall's Overview, its resting screen (Scott, 2026-12-17: "Home
// should be called Overview"; Home is the house in the middle of the town).
// Left, the painted town: a lit room has something for the family, and a
// building opens. Right, today's family calendar (Scott, 2026-12-19): all-day
// things on top, then everything on the clock in time order, what's over
// faded, a line at now and dinner at its time; tomorrow's at night. To-dos
// with no time are counted on the House's sign and listed inside it; school
// work is on the School's. Nothing is laid over the picture but the
// buildings' signs. Everything else (recipes, cooking, jobs, lists, lights,
// the mic) stays on the bar below. Presentation only.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Briefcase, CalendarClock, Check, ChevronRight, Flame, GraduationCap, HeartPulse, House, Landmark, Plane, ShoppingBag, TramFront, Trees, Users, type LucideIcon } from 'lucide-react'
import type { FamilyMember } from '@/types/family'
import { type Box, type TownBuilding } from '@/lib/town/places'
import { useTown } from '@/hooks/useTown'
import { inBuilding, isHot, type TownNote } from '@/lib/town/townNotes'
import { schoolOwns, schoolTodo, type SchoolTodo } from '@/lib/wall/school/schoolTodo'
import type { KioskHomeV1Props } from '../activity/kioskHomeTypes'
import { sameSchoolThing } from '@/lib/wall/school/schoolAhead'
import { taskIds, type CalendarAllDay, type CalendarRow } from '@/lib/wall/activity/overview'
import { TICK_HOLD_MS, dayCards } from '../activity/WallPicture'

const first = (m: Pick<FamilyMember, 'name'>) => m.name.split(' ')[0]

/** The picture: the town's own 1200 × 800 at 1290 wide, 70 down, on 1290 × 940,
 *  hung DROP lower so less lawn shows in front (Scott, 2026-12-17); the sky
 *  above it is painted on (kiosk-house.css, .th-town). */
const DROP = 70
const PIC = { w: 1290, h: 940, k: 1290 / 1200, top: 70 + DROP }
const on = ([x, y, w, h]: Box): Box => [x * PIC.k, y * PIC.k + PIC.top, w * PIC.k, h * PIC.k]
const px = (n: number) => `calc(${Math.round(n * 10) / 10} * var(--p))`
const boxCss = ([x, y, w, h]: Box): CSSProperties => ({ left: px(x), top: px(y), width: px(w), height: px(h) })

/** Each building's mark, the same as the apps': the name shows while a finger
 *  is on it (Scott, 2026-12-17: icons, with the full names on hover). */
const ICON: Record<string, LucideIcon> = { station: TramFront, friends: Users, school: GraduationCap, clinic: HeartPulse, bank: Landmark, park: Trees, home: House, stacks: Briefcase, shops: ShoppingBag }

/** Where each sign sits, in the picture's own units: over its roof. */
const SIGN: Record<string, [number, number]> = { station: [150, 216], friends: [477, 196], school: [717, 168], bank: [1032, 196], clinic: [1010, 360], park: [235, 372], home: [598, 394], stacks: [1050, 498], shops: [182, 500] }

function sign(b: TownBuilding, notes: TownNote[], due: number, bad: boolean, dinner: string | null, todo: number): { text: string | null; hot: boolean; badge: string | null } {
  if (b.id === 'school') return due ? { text: `${due} to do`, hot: true, badge: String(due) } : bad ? { text: 'No digest', hot: true, badge: '!' } : { text: 'All done', hot: false, badge: null }
  const mine = inBuilding(notes, b.id).filter(isHot)
  const today = mine.filter((n) => n.when === 'today').length
  if (today) return { text: `${today} today`, hot: true, badge: String(today) }
  // The day's to-dos with no time live in the House now (2026-12-19).
  if (b.id === 'home' && todo) return { text: `${todo} to do`, hot: true, badge: String(todo) }
  if (mine.length) return { text: `${mine.length} in 7 days`, hot: true, badge: String(mine.length) }
  return { text: b.id === 'home' ? dinner : null, hot: false, badge: null }
}

/** The digest's own asks for today, at most; the School page has them all. */
const DIGEST_ROWS = 2
/** The school runs to eighth grade, and the digest passes on its notes too. */
const OLDER_KIDS = /\bmiddle school only\b/i

/** What School still wants today: due by the next school day, or late and not
 *  ticked. What the digest asks for today comes last: it has no task to tick. */
export function schoolDue(rows: SchoolTodo[], p: Pick<KioskHomeV1Props, 'kids' | 'now'>, done: string[] = []): SchoolTodo[] {
  // On a Friday, Monday's is next.
  const reach = p.now.getDay() === 5 ? 3 : p.now.getDay() === 6 ? 2 : 1
  const monday = new Date(p.now.getFullYear(), p.now.getMonth(), p.now.getDate() + reach).toLocaleDateString('en-US', { weekday: 'long' })
  const handedIn = [...done, ...p.kids.flatMap((k) => (k.papers ?? []).filter((x) => x.done).map((x) => x.title))]
  let asked = 0
  return rows.filter((r) => {
    if (r.group === 'Coming up') return reach > 1 && r.note === monday
    if (r.group === 'Also in the digest') return r.note === 'Today' && !OLDER_KIDS.test(r.title) && !handedIn.some((t) => sameSchoolThing(t, r.title)) && ++asked <= DIGEST_ROWS
    return true
  })
}

/** Ticked here: it stays, marked, long enough to be taken back, even after the
 *  wall has re-read its list without it. `row` names the row a tick is on: a
 *  second child's tick holds the first's. */
function useTicks<T extends { key: string }>(rows: T[]) {
  const [ticked, setTicked] = useState<ReadonlyMap<string, { row: T; index: number }>>(new Map())
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  useEffect(() => () => { for (const t of timers.current.values()) clearTimeout(t) }, [])
  const drop = (k: string) => { clearTimeout(timers.current.get(k)); timers.current.delete(k); setTicked((m) => { const n = new Map(m); n.delete(k); return n }) }
  const flip = (k: string, row: T, index: number, write: (done: boolean) => void) => {
    if (ticked.has(k)) { drop(k); write(false); return }
    for (const [other, v] of ticked) if (v.row.key === row.key) { clearTimeout(timers.current.get(other)); timers.current.set(other, setTimeout(() => drop(other), TICK_HOLD_MS)) }
    const held = [...ticked.values()].find((v) => v.row.key === row.key)
    setTicked((m) => new Map(m).set(k, held ?? { row, index }))
    timers.current.set(k, setTimeout(() => drop(k), TICK_HOLD_MS))
    write(true)
  }
  const all = [...rows]
  for (const { row, index } of ticked.values()) {
    const at = all.findIndex((r) => r.key === row.key)
    // As it was when first ticked: a child who's done keeps their letter till it leaves.
    if (at !== -1) all[at] = row
    else all.splice(Math.min(index, all.length), 0, row)
  }
  return { all, ticked, flip }
}

function Ring({ done, label, onClick }: { done: boolean; label: string; onClick: () => void }) {
  return <button type="button" className={`th-ring${done ? ' is-on' : ''}`} aria-pressed={done} aria-label={label} onClick={onClick}>{done && <Check aria-hidden="true" strokeWidth={3.2} />}</button>
}

/** A row of the calendar; dinner and out the door bring their own tap. */
type CalRow = CalendarRow & { onTap?: () => void; dinner?: boolean; plan?: boolean }

type Ticks<T extends { key: string }> = ReturnType<typeof useTicks<T>>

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

function DayCalendar({ p, night, allDay, ticks, fit }: { p: KioskHomeV1Props; night: boolean; allDay: CalendarAllDay[]; ticks: Ticks<CalRow>; fit: { earlier: number; cut: number } }) {
  const { all, ticked, flip } = ticks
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
          const done = ticked.has(r.key)
          const words = <><b>{r.title}</b>{r.sub && <small>{r.sub}</small>}</>
          const open = r.open
          const onOpen = r.onTap ? r.onTap : !open ? undefined : open.startsWith('task-') && p.onOpenWork ? () => p.onOpenWork!(open.slice(5)) : () => p.onTapRow(open)
          const tasks = taskIds(r)
          return (
            <div key={r.key} className="th-cal-slot">
              {i === nowAt && <div className="th-now" role="separator" aria-label={`Now ${hm(p.now)}`}>Now {hm(p.now)}</div>}
              <div className={`th-cal-row${done ? ' is-done' : ''}${r.past ? ' is-past' : ''}${r.dinner ? ' is-dinner' : ''}`}>
                <span className="th-time">{r.time}{r.end && <small>to {r.end}</small>}</span>
                {onOpen
                  ? <button type="button" className="th-words th-edge" style={edge(r.owners, p.members)} onClick={onOpen}>{words}</button>
                  : <span className="th-words th-edge" style={edge(r.owners, p.members)}>{words}</span>}
                {r.plan && r.onTap
                  ? <button type="button" className="th-plan" onClick={r.onTap}>Plan dinner</button>
                  : <Dots ids={r.owners} members={p.members} />}
                {!done && tasks.length > 0 && p.onOpenWork && (
                  <button type="button" className="th-move" aria-label={`Move ${r.title} to another day`} onClick={() => p.onOpenWork!(tasks[0].slice(5))}>
                    <CalendarClock aria-hidden="true" />
                  </button>
                )}
                {r.ids.length > 0 && p.onCompleteRow && (
                  <Ring done={done} label={done ? `${r.title}, done. Tap to undo` : `Mark ${r.title} done`}
                    onClick={() => flip(r.key, r, all.indexOf(r), (d) => r.ids.forEach((id, n) => (d ? p.onCompleteRow! : p.onUndoRow ?? (() => {}))(id, n ? undefined : r.title)))} />
                )}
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

/** Away mode and heaters left on (Home Assistant). Shown only when there is
 *  one; a heater can be turned off from here, never on. */
function HouseAlerts({ alerts }: { alerts: NonNullable<KioskHomeV1Props['homeAlerts']> }) {
  if (!alerts.warnings.length) return null
  return (
    <section className="th-house" aria-label="The house" role="status">
      {alerts.warnings.map((w) => {
        const Mark = w.kind === 'away' ? Plane : Flame
        return (
          <div key={w.id} className="th-row th-alert">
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
  const { notes, digest, onOpen, calendar, tomorrowCalendar, todo, done } = p.town!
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
  const schools = schoolOwns(school)
  const ids = new Set(school.flatMap((s) => [...s.ids, ...s.kids.map((k) => k.taskId)]).map((id) => `task-${id}`))
  const inTown = notes.filter((n) => !ids.has(`task-${n.id}`))
  // The day on the clock: what's on the calendar, out the door in the
  // morning (first thing tomorrow at night), and dinner at its time.
  const cal = night ? tomorrowCalendar : calendar
  const t0 = p.now.getTime()
  const dayStart = new Date(p.now.getFullYear(), p.now.getMonth(), p.now.getDate() + (night ? 1 : 0)).getTime()
  let day: CalRow[] = cal.timed.filter((r) => r.kind === 'event' || !schools(r))
  const put = (r: CalRow) => { const at = day.findIndex((x) => x.at > r.at); day.splice(at === -1 ? day.length : at, 0, r) }
  const door = lead?.id === 'door' ? lead : null
  if (door) {
    const at = dayStart + (p.anchors.morning?.end ?? hmMin(door.time)) * 60_000
    put({ key: 'door', title: door.title, time: door.time, end: null, sub: door.line ?? null, owners: door.owners, ids: [], open: null, past: !night && at + 10 * 60_000 <= t0, now: false, kind: 'event', at, onTap: door.onTap })
  }
  if (dinner && !night) {
    const at = dinner.at ?? dayStart + p.anchors.dinner * 60_000
    // The calendar's own dinner is this same dinner: say it once.
    day = day.filter((r) => r.key !== dinner.id && !(planned && r.kind === 'event' && Math.abs(r.at - at) <= HOUR && (/\b(dinner|supper)\b/i.test(r.title) || r.title.trim().toLowerCase() === dinner.title.trim().toLowerCase())))
    put({
      key: 'dinner', title: planned ? dinner.title : 'Dinner', time: planned ? dinner.time : hm(new Date(at)), end: null,
      sub: planned ? (dinner.line && dinner.line !== dinner.title ? dinner.line : null) : 'Nothing planned yet', owners: [], ids: [], open: null,
      past: at + HOUR <= t0, now: false, kind: 'event', at, onTap: dinner.onTap, dinner: true, plan: !planned,
    })
  }
  const ticks = useTicks(day)
  // Whole rows only: what's over gives way first, then the day's end; the
  // footer counts both.
  const box = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ earlier: 0, cut: 0 })
  const sizeKey = [night, digest?.bad, p.homeAlerts?.warnings.map((w) => w.id).join(','), cal.allDay.map((a) => a.key).join(','), ...ticks.all.map((r) => `${r.key}:${r.past}:${r.title}`)].join('|')
  const [sized, setSized] = useState(sizeKey)
  if (sized !== sizeKey) { setSized(sizeKey); setFit({ earlier: 0, cut: 0 }) }
  useLayoutEffect(() => {
    const b = box.current
    if (!b || b.scrollHeight <= b.clientHeight + 2) return
    const f = fitRows(ticks.all, fit)
    if (f.earlier < f.past) setFit({ ...fit, earlier: fit.earlier + 1 })
    else if (f.cut.length < f.cuttable) setFit({ ...fit, cut: fit.cut + 1 })
  })
  return (
    <div className="th" data-home={night ? 'night' : 'day'}>
      <section className="th-town" aria-label="The town">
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
      <div ref={box} className="th-side">
        {p.homeAlerts && <HouseAlerts alerts={p.homeAlerts} />}
        {digest?.bad && <p className="th-bad" role="status">{digest.text}</p>}
        <DayCalendar p={p} night={night} allDay={cal.allDay} ticks={ticks} fit={fit} />
      </div>
    </div>
  )
}
