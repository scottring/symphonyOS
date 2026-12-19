// The kitchen wall's Overview, its resting screen (Scott, 2026-12-17: "Home
// should be called Overview"; Home is the house in the middle of the town).
// Left, the painted town: a lit room has something for the family, and a
// building opens. Right, three lists, each thing once: School (due or late,
// and not ticked), the rest of today with dinner at its time, and what's
// coming up. Nothing is laid over the picture but the buildings' signs. Everything else (recipes, cooking, jobs,
// lists, lights, the mic) stays on the bar below. Presentation only.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Briefcase, CalendarClock, Check, ChevronRight, Moon, Flame, GraduationCap, HeartPulse, House, Landmark, Plane, ShoppingBag, TramFront, Trees, Users, type LucideIcon } from 'lucide-react'
import type { FamilyMember } from '@/types/family'
import { type Box, type TownBuilding } from '@/lib/town/places'
import { useTown } from '@/hooks/useTown'
import { inBuilding, isHot, type TownNote } from '@/lib/town/townNotes'
import { schoolTodo, type DigestLine, type SchoolTodo } from '@/lib/wall/school/schoolTodo'
import type { KioskHomeV1Props } from '../activity/kioskHomeTypes'
import { sameSchoolThing } from '@/lib/wall/school/schoolAhead'
import type { OverviewRow } from '@/lib/wall/activity/overview'
import { TICK_HOLD_MS, dayCards, kidDayLine } from '../activity/WallPicture'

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

/** The most each list shows. When they don't all fit whole, the days ahead
 *  give way first, then school's extra rows, then today; the heading counts
 *  the rest. */
const MOST = { school: 6, today: 8, ahead: 6 }
const LEAST = { school: 2, today: 3, ahead: 2 }
type Caps = typeof MOST

function sign(b: TownBuilding, notes: TownNote[], due: number, bad: boolean, dinner: string | null): { text: string | null; hot: boolean; badge: string | null } {
  if (b.id === 'school') return due ? { text: `${due} to do`, hot: true, badge: String(due) } : bad ? { text: 'No digest', hot: true, badge: '!' } : { text: 'All done', hot: false, badge: null }
  const mine = inBuilding(notes, b.id).filter(isHot)
  const today = mine.filter((n) => n.when === 'today').length
  if (today) return { text: `${today} today`, hot: true, badge: String(today) }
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

function Head({ title, more, onOpen, children }: { title: string; more: number; onOpen?: () => void; children?: ReactNode }) {
  const words = <><h2>{title}</h2>{children}{(more > 0 || onOpen) && <span className="th-more">{more > 0 ? `${more} more` : ''}{onOpen && <ChevronRight aria-hidden="true" />}</span>}</>
  return onOpen
    ? <button type="button" className="th-head" onClick={onOpen} aria-label={`${title}${more > 0 ? `, ${more} more` : ''}. Open`}>{words}</button>
    : <div className="th-head">{words}</div>
}

function Ring({ done, label, onClick }: { done: boolean; label: string; onClick: () => void }) {
  return <button type="button" className={`th-ring${done ? ' is-on' : ''}`} aria-pressed={done} aria-label={label} onClick={onClick}>{done && <Check aria-hidden="true" strokeWidth={3.2} />}</button>
}

/** A row of Today or Coming up; dinner and what leads bring their own tap. */
type DayRow = OverviewRow & { onTap?: () => void; dinner?: boolean }

/** "6:30" → minutes, read as the next time the clock says it after `from`. */
const mins = (t: string, from: number) => { const [h, m] = t.split(':').map(Number); const v = (h % 12) * 60 + (m || 0); return v >= from ? v : v + 720 }

type Ticks<T extends { key: string }> = ReturnType<typeof useTicks<T>>

function SchoolList({ p, ticks, later, cap, digest, night }: { p: KioskHomeV1Props; ticks: Ticks<SchoolTodo>; later: number; cap: number; digest: DigestLine | null; night: boolean }) {
  const bags = kidDayLine(p, night)
  const { all, ticked, flip } = ticks
  return (
    <section aria-label="School">
      <Head title="School" more={Math.max(0, all.length - cap) + later} onOpen={p.onOpenSchool}>
        {bags && <span className="th-aside">{bags.when === 'Today' ? bags.text : `${bags.when}: ${bags.text}`}</span>}
      </Head>
      {digest?.bad && <p className="th-bad" role="status">{digest.text}</p>}
      {all.slice(0, cap).map((r, i) => {
        const single = `${r.key}:all`
        const done = r.kids.length ? r.kids.every((k) => ticked.has(`${r.key}:${k.member.id}`)) : ticked.has(single)
        const late = r.group === 'Still open'
        const note = r.group === 'Also in the digest' ? 'Today, from the digest' : r.note ?? r.group
        const work = r.kids[0]?.taskId ?? r.ids[0]
        const words = <><b>{r.title}</b><small className={late ? 'is-late' : ''}>{note}</small></>
        const onOpen = work && p.onOpenWork ? () => p.onOpenWork!(work) : p.onOpenSchool
        return (
          <div key={r.key} className={`th-row${done ? ' is-done' : ''}`}>
            {onOpen ? <button type="button" className="th-words" onClick={onOpen}>{words}</button> : <span className="th-words">{words}</span>}
            {r.kids.length > 0 && p.onKidDone ? r.kids.map(({ member, taskId }) => {
              const k = `${r.key}:${member.id}`, yes = ticked.has(k)
              return (
                <button key={member.id} type="button" className={`th-kid${yes ? ' is-on' : ''}`} style={{ '--c': member.color || '#2463b8' } as CSSProperties} aria-pressed={yes}
                  aria-label={yes ? `${first(member)}: ${r.title}, done. Tap to undo` : `${first(member)}: mark ${r.title} done`} onClick={() => flip(k, r, i, (d) => p.onKidDone!(taskId, member.id, d))}>
                  {yes ? <Check aria-hidden="true" strokeWidth={3.2} /> : first(member)[0]}
                </button>
              )
            }) : (r.ids.length || r.kids.length) && p.onCompleteRow ? (
              <Ring done={done} label={done ? `${r.title}, done. Tap to undo` : `Mark ${r.title} done`}
                onClick={() => flip(single, r, i, (d) => [...new Set([...r.ids, ...r.kids.map((k) => k.taskId)])].forEach((id, n) => (d ? p.onCompleteRow! : p.onUndoRow ?? (() => {}))(`task-${id}`, n ? undefined : r.title)))} />
            ) : null}
          </div>
        )
      })}
      {!all.length && <p className="th-quiet">{digest?.bad ? 'Nothing from before is still open.' : 'All done. Nothing is due.'}</p>}
    </section>
  )
}

/** A row that is only tasks: those can move to another day; routines and
 *  events can't. */
const taskIds = (r: DayRow) => (r.ids.length > 0 && r.ids.every((id) => id.startsWith('task-')) ? r.ids : [])

/** At night, what's left can be put off in one go so the lights really go
 *  out (Scott, 2026-12-18: "I'm obviously not going to get that done
 *  tonight"). The first tap asks, the second moves them. */
function PutOff({ rows, onPush }: { rows: DayRow[]; onPush: (id: string) => void }) {
  const [sure, setSure] = useState(false)
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 5000); return () => clearTimeout(t) }, [sure])
  if (!rows.length) return null
  const n = rows.length
  const words = n === 1 ? 'it' : `all ${n}`
  return (
    <button type="button" className={`th-putoff${sure ? ' is-sure' : ''}`}
      onClick={() => { if (!sure) { setSure(true); return } setSure(false); rows.forEach((r) => taskIds(r).forEach(onPush)) }}>
      <Moon aria-hidden="true" />{sure ? `Tap again to move ${words} to tomorrow` : `Not tonight: move ${words} to tomorrow`}
    </button>
  )
}

function DayList({ title, empty, p, ticks, cap, night = false }: { title: string; empty: string; p: KioskHomeV1Props; ticks: Ticks<DayRow>; cap: number; night?: boolean }) {
  const { all, ticked, flip } = ticks
  // Dinner is never the one left out.
  const shown = all.slice(0, cap), dinner = all.find((r) => r.dinner)
  if (dinner && !shown.includes(dinner)) shown.splice(-1, 1, dinner)
  return (
    <section aria-label={title}>
      <Head title={title} more={Math.max(0, all.length - cap)} onOpen={p.onOpenDay} />
      {shown.map((r, i) => {
        const done = ticked.has(r.key)
        const who = r.owners.map((id) => p.members.find((m) => m.id === id)).filter((m): m is FamilyMember => !!m).map(first).filter((n) => !r.title.includes(n)).join(' and ')
        const note = [r.note, who].filter(Boolean).join(', ')
        const words = <><b>{r.title}</b>{note && <small className={r.late ? 'is-late' : ''}>{note}</small>}</>
        const open = r.open ?? r.ids[0]
        const onOpen = r.onTap ? r.onTap : !open ? undefined : open.startsWith('task-') && p.onOpenWork ? () => p.onOpenWork!(open.slice(5)) : () => p.onTapRow(open)
        return (
          <div key={r.key} className={`th-row${done ? ' is-done' : ''}${r.dinner ? ' is-dinner' : ''}`}>
            {r.time && <span className="th-time">{r.time}</span>}
            {onOpen ? <button type="button" className="th-words" onClick={onOpen}>{words}</button> : <span className="th-words">{words}</span>}
            {!done && taskIds(r).length > 0 && p.onOpenWork && (
              <button type="button" className="th-move" aria-label={`Move ${r.title} to another day`} onClick={() => p.onOpenWork!(taskIds(r)[0].slice(5))}>
                <CalendarClock aria-hidden="true" />
              </button>
            )}
            {r.ids.length > 0 && p.onCompleteRow && (
              <Ring done={done} label={done ? `${r.title}, done. Tap to undo` : `Mark ${r.title} done`}
                onClick={() => flip(r.key, r, i, (d) => r.ids.forEach((id, n) => (d ? p.onCompleteRow! : p.onUndoRow ?? (() => {}))(id, n ? undefined : r.title)))} />
            )}
          </div>
        )
      })}
      {!all.length && <p className="th-quiet">{empty}</p>}
      {night && p.onPushTask && <PutOff rows={all.filter((r) => !ticked.has(r.key) && taskIds(r).length > 0)} onPush={(id) => p.onPushTask!(id, 'tomorrow')} />}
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
  const { notes, digest, onOpen, today, ahead, done } = p.town!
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
  const names = new Set(school.map((s) => s.title.trim().toLowerCase()))
  const schools = (r: OverviewRow) => ids.has(r.key) || (r.ids.length > 0 && r.ids.every((id) => ids.has(id))) || names.has(r.title.trim().toLowerCase())
  const inTown = notes.filter((n) => !ids.has(`task-${n.id}`))
  const own = (c: NonNullable<typeof lead>, time: string, over: Partial<DayRow> = {}): DayRow => ({ key: c.id, title: c.title, time, note: c.line?.split('\n')[0] ?? null, late: false, owners: [], ids: [], open: null, onTap: c.onTap, ...over })
  // Today, by the clock: what leads says when ("in 40 min"), and dinner is at
  // its time, all day, eaten or not.
  const day: DayRow[] = today.filter((r) => !schools(r))
  const at = night || !lead ? -1 : day.findIndex((r) => r.key === lead.id || r.ids.includes(lead.id))
  if (at !== -1 && lead?.lead && lead.lead !== 'next') day[at] = { ...day[at], note: lead.lead === 'now' ? 'Now' : lead.lead }
  const door = lead?.id === 'door' ? lead : null
  if (door && !night) day.unshift(own(door, door.time))
  if (dinner) {
    const from = Math.max(0, p.now.getHours() * 60 + p.now.getMinutes() - 60)
    const after = day.findIndex((r) => !r.time || mins(r.time, from) > p.anchors.dinner)
    day.splice(after === -1 ? day.length : after, 0, own(dinner, dinner.time, { key: 'dinner', note: 'Dinner', dinner: true }))
  }
  const coming: DayRow[] = ahead.filter((r) => !schools(r))
  if (door && night) coming.unshift(own(door, `${(p.weekend.tomorrowLabel || 'Tomorrow').slice(0, 3)} ${door.time}`))
  const schoolTicks = useTicks(due)
  const todayTicks = useTicks(day)
  const aheadTicks = useTicks(coming)
  // Whole rows only: what doesn't fit is counted in its heading.
  const box = useRef<HTMLDivElement>(null)
  const [caps, setCaps] = useState<Caps>(MOST)
  const sizeKey = [digest?.bad, p.homeAlerts?.warnings.map((w) => w.id).join(','), ...[...schoolTicks.all, ...todayTicks.all, ...aheadTicks.all].map((r) => `${r.key}:${r.note}`), schoolTicks.all.length, todayTicks.all.length].join('|')
  const [sized, setSized] = useState(sizeKey)
  if (sized !== sizeKey) { setSized(sizeKey); setCaps(MOST) }
  useLayoutEffect(() => {
    const b = box.current
    if (!b || b.scrollHeight <= b.clientHeight + 2) return
    const shown = { school: Math.min(caps.school, schoolTicks.all.length), today: Math.min(caps.today, todayTicks.all.length), ahead: Math.min(caps.ahead, aheadTicks.all.length) }
    const order = ['ahead', 'school', 'today'] as const
    const give = order.find((k) => shown[k] > LEAST[k]) ?? order.find((k) => shown[k] > 1)
    if (give) setCaps({ ...caps, [give]: shown[give] - 1 })
  })
  return (
    <div className="th" data-home={night ? 'night' : 'day'}>
      <section className="th-town" aria-label="The town">
        {town.flatMap((b) => b.rooms).filter((r) => lit.has(r.id)).map((r) => {
          const b = on(r.light)
          return <span key={r.id} data-lit={r.id} className="th-lit" aria-hidden="true" style={{ ...boxCss(b), backgroundPosition: `${px(-b[0])} ${px(DROP - b[1])}` }} />
        })}
        {town.map((b) => {
          const s = sign(b, inTown, owed, !!digest?.bad, planned ? `Dinner at ${dinner!.time}` : null)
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
        <SchoolList p={p} ticks={schoolTicks} later={school.length - due.length} cap={caps.school} digest={digest} night={night} />
        <DayList title={night ? 'Left from today' : 'Today'} empty="Nothing left today." p={p} ticks={todayTicks} cap={caps.today} night={night} />
        <DayList title="Coming up" empty="Nothing in the next week." p={p} ticks={aheadTicks} cap={caps.ahead} />
      </div>
    </div>
  )
}
