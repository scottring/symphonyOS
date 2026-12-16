// The kitchen wall's Home as the picture Today, sized for the wall (Scott,
// 2026-12-04: the illustrated wall "still looks like garbage … fewer, bigger
// blocks, larger text, less app chrome, and content that doesn't sit on top
// of the illustration"; then "shouldn't we just make it look a lot like the
// new today page, just formatted for the specific size of the touch
// screen?").
//
// The canvas draws the sky: the date, the clock, the print and the sun's
// path (times only). Below it the paper sheet holds four blocks that never
// move (Scott, 2026-12-09: "the kitchen wall is a fucking mess"):
//
//   Today     the next thing, large, with how long until it; then what's
//             after it. Out the door leads in the morning. After bedtime:
//             tomorrow.
//   Dinner    tonight's dinner with its picture, all day, whole name showing.
//             It never takes over the sheet; when it's next, it's marked.
//             (After bedtime: what's left from today.)
//   School    the kids' specials and bags, late work, then homework and what
//             the school digests ask, by date
//   To do     a kids' job whose time has come, what's late today, the
//             untimed things, then what yesterday left (after bedtime: who
//             waits on us)
//
// Nothing scrolls and nothing is cut mid-word on one line: each block shows a
// fixed few and says how many more. Every row opens something; a To do row
// ticks off where it stands (Scott, 2026-12-11: "you can't click to complete
// tasks on the home page, it just takes you to a much denser more difficult
// to interact with list of mixed tasks").
// Presentation only.
import { createElement, useEffect, useRef, useState, type ReactNode } from 'react'
import { BookOpen, Cake, Check, Clock, DoorOpen, GraduationCap, Megaphone, Utensils } from 'lucide-react'
import type { FamilyMember } from '@/types/family'
import { itemIcon } from '@/lib/today/itemIcon'
import { stillOnToday } from '@/lib/wall/wallMomentsModel'
import { DINNER_ROW, celebrates, wallDayRows, type WallDayRow } from '@/lib/wall/activity/wallDay'
import { boardAssignments } from '@/lib/wall/activity/wallBoard'
import { sameSchoolThing, schoolDayLabel, schoolOrder } from '@/lib/wall/school/schoolAhead'
import { whenDay } from '@/lib/wall/school/schoolPage'
import { dueJobs, type WallJob } from '@/lib/wall/jobs/wallJobs'
import { comicFor } from '@/lib/wall/jobs/jobComics'
import { JobArt } from '../jobs/JobArt'
import type { KioskHomeV1Props } from './kioskHomeTypes'
import { Photo } from './KioskStages'

/** Rows in each lower block. */
const ROWS = 3
/** What follows the next thing in Today, when its name fits one line. */
const AFTER = 2

const first = (m: Pick<FamilyMember, 'name'>) => m.name.split(' ')[0]
/** "4:15 PM" → "4:15", "4p" → "4:00". */
const clock = (t: string) => { const m = t.match(/^(\d{1,2})(?::(\d{2}))?/); return m ? `${m[1]}:${m[2] ?? '00'}` : t }
const hhmm = (min: number) => `${((Math.floor(min / 60) + 11) % 12) + 1}:${String(min % 60).padStart(2, '0')}`

function inTime(now: Date, at: number): string {
  const min = Math.round((at - now.getTime()) / 60_000)
  if (min <= 0) return 'now'
  if (min < 60) return `in ${min} min`
  // Hours off, a countdown is noise.
  if (min > 180) return new Date(at).getHours() >= 17 ? 'tonight' : 'next'
  const h = Math.floor(min / 60), m = min % 60
  return `in ${h}h${m >= 5 ? ` ${m}m` : ''}`
}

function People({ ids, members }: { ids: string[]; members: FamilyMember[] }) {
  const who = ids.map((id) => members.find((m) => m.id === id)).filter((m): m is FamilyMember => !!m)
  if (!who.length) return null
  return (
    <span className="kq-people">
      {who.map((m) => <span key={m.id} className="kq-person"><i style={{ background: m.color || undefined }} aria-hidden="true" />{first(m)}</span>)}
    </span>
  )
}

interface Card {
  id: string
  kind: string
  time: string
  title: string
  line?: string | null
  owners: string[]
  special?: boolean
  photo?: string | null
  /** When it starts, for what's still ahead. */
  at?: number | null
  /** "in 40 min", "now", "first thing": the one that leads says when. */
  lead?: string
  icon?: ReactNode
  onTap?: () => void
}

const rowIcon = (r: WallDayRow) => createElement(celebrates(r.title) ? Cake : r.dinner ? Utensils : itemIcon(r.title) ?? Clock, { 'aria-hidden': true, strokeWidth: 1.8 })

function rowCard(r: WallDayRow, p: KioskHomeV1Props): Card {
  return {
    id: r.id, kind: r.dinner ? 'dinner' : r.kind, time: r.end ? `${clock(r.time)} – ${clock(r.end)}` : clock(r.time), title: r.title, line: r.sub,
    owners: r.owners, special: r.special, icon: rowIcon(r), at: r.startsAt,
    photo: r.dinner ? p.dinner?.imageUrl : null,
    onTap: r.id === DINNER_ROW ? openDinner(p) : () => p.onTapRow(r.id),
  }
}

const openDinner = (p: KioskHomeV1Props) => p.onOpenDinner ?? (p.dinner?.hasRecipe ? p.onOpenRecipe : p.onStartCooking)

/** The day: the next thing, what follows it, and dinner on its own. Out
 *  the door leads in the morning, ahead of school. What has passed is on the
 *  path; a task whose time passed waits in To do. */
export function dayCards(p: KioskHomeV1Props, night: boolean): { lead: Card | null; rest: Card[]; dinner: Card | null } {
  const now = p.now
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const kidsIds = p.kids.map((k) => k.member.id)
  const doorCard = (time: string, bags: string[], lead?: string): Card => ({
    id: 'door', kind: 'door', time, title: 'Out the door', line: bags.length ? `In the bag · ${bags.join(' · ')}` : null, owners: night ? [] : kidsIds, lead,
    icon: <DoorOpen aria-hidden="true" strokeWidth={1.8} />, onTap: p.onOpenDay,
  })
  if (night) {
    const start = new Date(now); start.setHours(0, 0, 0, 0)
    const rows = wallDayRows(p.weekend.tomorrow, { now: start, members: p.members, dinnerMin: p.anchors.dinner })
    const bags = p.kids.filter((k) => (k.tomorrowBag ?? []).length).map((k) => `${first(k.member)}: ${(k.tomorrowBag ?? []).join(', ')}`)
    const all = [...(p.tomorrow.outTheDoor ? [doorCard(p.tomorrow.outTheDoor, bags)] : []), ...rows.map((r) => rowCard(r, p))]
    return { lead: all[0] ? { ...all[0], lead: `${p.weekend.tomorrowLabel || 'tomorrow'}, first thing` } : null, rest: all.slice(1), dinner: null }
  }
  const rows = wallDayRows(p.weekend.rows, { now, members: p.members, dinner: p.dinner, dinnerMin: p.anchors.dinner })
  const left = rows.filter((r) => !r.past)
  const m = p.anchors.morning
  const doorOn = !!m && p.pick.screen === 'out-the-door' && nowMin < m.end + 10
  const door: Card[] = doorOn
    ? [doorCard(hhmm(m.end), p.kids.filter((k) => k.bag.length).map((k) => `${first(k.member)}: ${k.bag.join(', ')}`), inTime(now, new Date(now).setHours(Math.floor(m.end / 60), m.end % 60, 0, 0)))]
    : []
  const t0 = now.getTime()
  // What's on now leads until the next thing is an hour off. Not the school
  // day: from the kitchen, what comes after it is the news.
  const ahead = left.find((r) => (r.startsAt != null ? r.startsAt > t0 : true))
  const under = left.find((r) => r.startsAt != null && r.startsAt <= t0 && !/^school\b/i.test(r.title))
  const soon = !!ahead && (ahead.startsAt == null || ahead.startsAt - t0 <= 60 * 60_000)
  const nextId = doorOn ? null : ((soon ? ahead : under ?? ahead) ?? left[0])?.id
  const all = [...door, ...left.map((r) => {
    const c = rowCard(r, p)
    if (r.id !== nextId) return c
    return { ...c, lead: r.startsAt == null ? 'next' : inTime(now, r.startsAt) }
  })]
  // Dinner keeps its own block all day, eaten or not (Scott, 2026-12-08:
  // "easily see what the dinner is"); when it's next, it's marked there.
  const eaten = rows.find((r) => r.dinner)
  const dinner = all.find((c) => c.kind === 'dinner') ?? (eaten ? rowCard(eaten, p) : {
    id: 'no-dinner', kind: 'dinner', time: hhmm(p.anchors.dinner), title: 'Nothing planned yet', owners: [],
    icon: <Utensils aria-hidden="true" strokeWidth={1.8} />, onTap: p.onOpenDinner,
  })
  const others = all.filter((c) => c.kind !== 'dinner')
  const lead = others.find((c) => c.lead) ?? null
  // After the next thing: what's still to start, not what's under way.
  return { lead, rest: others.filter((c) => c !== lead && (c.at == null || c.at > t0)), dinner }
}

/** A card's place on the sheet: a button when it opens something. */
function Tap({ c, className, children, label }: { c: Card; className: string; children: ReactNode; label: string }) {
  return c.onTap
    ? <button type="button" className={className} onClick={c.onTap} aria-label={label}>{children}</button>
    : <div className={className}>{children}</div>
}

/** Today's block: the next thing in large type, then what follows it. */
function Now({ lead, rest, members, night, onMore }: { lead: Card | null; rest: Card[]; members: FamilyMember[]; night: boolean; onMore?: () => void }) {
  const big = lead ?? rest[0] ?? null
  const after = rest.filter((c) => c !== big)
  const long = !!big && big.title.length > 40
  const shown = long ? [] : after.slice(0, AFTER)
  const more = after.length - shown.length
  if (!big) {
    return <div className="kq-now is-quiet"><p>{night ? 'Nothing on the clock tomorrow.' : 'Nothing else on the calendar today.'}</p></div>
  }
  return (
    <div className={`kq-now${big.special ? ' is-special' : ''}`}>
      <Tap c={big} className={`kq-next${long ? ' is-long' : ''}`} label={`${big.lead ? `Next, ${big.lead}: ` : ''}${big.title}, ${big.time}`}>
        <span className="kq-next-time">{big.icon}{big.time}{big.lead && <em> · {big.lead}</em>}</span>
        <span className="kq-next-title">{big.title}</span>
        {(big.owners.length > 0 || big.line) && <span className="kq-next-foot"><People ids={big.owners} members={members} />{big.line && <span className="kq-next-line">{big.line}</span>}</span>}
      </Tap>
      {(shown.length > 0 || more > 0) && (
        <ul className="kq-after">
          {shown.map((c) => (
            <li key={c.id}><Tap c={c} className="kq-after-row" label={`${c.title}, ${c.time}`}>
              <span className="kq-when">{c.time}</span><span className="kq-after-t">{c.title}</span><People ids={c.owners} members={members} />
            </Tap></li>
          ))}
          {more > 0 && <li><button type="button" className="kq-more" onClick={onMore} disabled={!onMore}>+{more} more {night ? 'tomorrow' : 'today'}</button></li>}
        </ul>
      )}
    </div>
  )
}

/** Dinner's block: its picture, its time, its whole name. */
function Dinner({ c }: { c: Card }) {
  const none = c.id === 'no-dinner'
  const body = (
    <>
      <span className="kq-dinner-words">
        <span className="kq-next-time">{c.icon}{`Dinner · ${c.time}`}{c.lead && <em> · {c.lead}</em>}</span>
        <span className={`kq-dinner-title${c.title.length > 40 ? ' is-long' : ''}`}>{c.title}</span>
      </span>
      {c.photo && <span className="kq-dinner-photo"><Photo url={c.photo} /></span>}
    </>
  )
  // Marked when it's close; hours off, "tonight" says enough.
  const soon = !!c.lead && c.lead !== 'tonight' && c.lead !== 'next'
  const cls = `kq-dinner${soon ? ' is-lead' : ''}${c.special ? ' is-special' : ''}${none ? ' is-none' : ''}${c.photo ? ' has-photo' : ''}`
  return c.onTap
    ? <button type="button" className={cls} onClick={c.onTap} aria-label={`${c.lead ? `Next, ${c.lead}: ` : ''}Dinner, ${c.title}, ${c.time}`}>{body}</button>
    : <div className={cls}>{body}</div>
}

/** Each job once, though it's on both kids' lists. */
function allJobs(p: KioskHomeV1Props): WallJob[] {
  const seen = new Set<string>()
  return (p.jobs?.kids ?? []).flatMap((k) => k.jobs).filter((j) => (seen.has(j.id) ? false : (seen.add(j.id), true)))
}

interface SchoolRow { key: string; icon: ReactNode; when: string; title: string; late?: boolean; onTap?: () => void }

const schoolIcon = (icon: typeof BookOpen) => createElement(icon, { 'aria-hidden': true, strokeWidth: 1.8 })

/** The kids' specials and bags in one line: "Liam Music · Mia bring Library book". */
export function kidDayLine(p: KioskHomeV1Props, night: boolean): { when: 'Today' | 'Tomorrow'; text: string } | null {
  // Once school is out, what matters is tomorrow's.
  const next = night || p.now.getHours() >= 15
  const kidDay = p.kids.flatMap((k) => {
    const special = next ? k.tomorrowSpecial : k.special
    const bag = (next ? k.tomorrowBag : k.bag) ?? []
    // "bring Library book" already says Library.
    const said = !!special && bag.some((b) => b.toLowerCase().includes(special.toLowerCase()))
    return special || bag.length ? [`${first(k.member)} ${[said ? null : special, bag.length ? `bring ${bag.join(', ')}` : null].filter(Boolean).join(', ')}`] : []
  })
  return kidDay.length ? { when: next ? 'Tomorrow' : 'Today', text: kidDay.join(' · ') } : null
}

/** School, by date: the kids' specials and bags, late work in one line, then
 *  homework and what the digests ask, soonest first. */
function schoolRows(p: KioskHomeV1Props, night: boolean): { rows: SchoolRow[]; homework: Set<string> } {
  const kidDay = kidDayLine(p, night)
  // Reading and practice are the kids' own lists; this is what school set.
  const work = boardAssignments(p.kids).filter((a) => a.taskId)
  const late = work.filter((a) => a.late)
  const open = (id: string | null) => (id && p.onOpenWork ? () => p.onOpenWork!(id) : p.onOpenSchool)
  const ahead = [
    ...work.filter((a) => !a.late).map((a) => {
      const due = (a.when ?? '').replace(/^(due|for)\s+/i, '')
      const on = due ? whenDay(due, p.now) : null
      const inDays = on ? Math.round((on.getTime() - new Date(p.now).setHours(12, 0, 0, 0)) / 86_400_000) : null
      return { key: a.key, icon: schoolIcon(BookOpen), when: on ? schoolDayLabel(on, p.now) : 'Soon', title: a.title, inDays, optional: false, onTap: open(a.taskId) }
    }),
    ...(p.board?.school ?? []).filter((s) => !work.some((a) => sameSchoolThing(a.title, s.title)))
      .map((s) => ({ key: `digest-${s.title}`, icon: schoolIcon(Megaphone), ...s, onTap: p.onOpenSchool })),
  ].sort((a, b) => schoolOrder(a) - schoolOrder(b))
  return {
    rows: [
      ...(kidDay ? [{ key: 'kids', icon: schoolIcon(GraduationCap), when: kidDay.when, title: kidDay.text, onTap: p.onOpenSchool ?? (() => p.onOpenKid(p.kids[0].member)) }] : []),
      ...(late.length ? [{ key: 'late', icon: schoolIcon(BookOpen), when: late.length > 1 ? `${late.length} late` : 'Late', title: late.length > 1 ? `${late[0].title} and ${late.length - 1} more` : late[0].title, late: true, onTap: late.length > 1 ? p.onOpenSchool : open(late[0].taskId) }] : []),
      ...ahead,
    ],
    homework: new Set(work.map((a) => a.title.trim().toLowerCase())),
  }
}

/** A kids' job whose time has come, with its drawing: it heads To do. */
function jobsNow(p: KioskHomeV1Props) {
  const left = p.weekend.rows.filter(stillOnToday)
  return dueJobs(allJobs(p), p.now, left.flatMap((r) => (r.startsAt != null ? [r.startsAt] : []))).slice(0, 2).map((j) => {
    const comic = comicFor(j)
    return { key: `job-${j.id}`, title: j.title, note: ['Now', j.when].filter(Boolean).join(' · '), owners: j.kidIds, art: <JobArt picture={j.picture} />, onTap: comic && p.onOpenComic ? () => p.onOpenComic!(comic.id) : p.onOpenJobs }
  })
}

function Head({ title, more, onMore }: { title: string; more?: number; onMore?: () => void }) {
  return (
    <div className="kq-head">
      <h2>{title}</h2>
      {more ? (onMore
        ? <button type="button" className="kq-more" onClick={onMore}>+{more} more</button>
        : <span className="kq-more">+{more} more</span>) : null}
    </div>
  )
}

interface TodoItem { key: string; title: string; note?: string; owners: string[]; art?: ReactNode; ids?: string[]; onTap?: () => void }

/** How long a ticked row stays, checked, before it leaves: long enough to
 *  see it took and tap it again to undo. */
export const TICK_HOLD_MS = 6000

/** To do: a row with a task behind it is its own check. Tapped, the check
 *  fills and the row is struck through; tapped again before it leaves, it
 *  comes back. */
export function TodoBlock({ title, todo, p, limit = ROWS }: { title: string; todo: TodoItem[]; p: KioskHomeV1Props; limit?: number }) {
  const [ticked, setTicked] = useState<ReadonlyMap<string, { item: TodoItem; index: number }>>(new Map())
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  useEffect(() => () => { for (const t of timers.current.values()) clearTimeout(t) }, [])
  const drop = (key: string) => {
    clearTimeout(timers.current.get(key)); timers.current.delete(key)
    setTicked((m) => { const n = new Map(m); n.delete(key); return n })
  }
  const tick = (t: TodoItem, index: number) => {
    const ids = t.ids ?? []
    if (ticked.has(t.key)) {
      drop(t.key)
      ids.forEach((id, i) => p.onUndoRow?.(id, i === 0 ? t.title : undefined))
      return
    }
    setTicked((m) => new Map(m).set(t.key, { item: t, index }))
    timers.current.set(t.key, setTimeout(() => drop(t.key), TICK_HOLD_MS))
    ids.forEach((id, i) => p.onCompleteRow!(id, i === 0 ? t.title : undefined))
  }
  // A ticked row the wall's refetch has already dropped keeps its place
  // until it leaves.
  const rows = [...todo]
  for (const [key, { item, index }] of ticked) if (!rows.some((t) => t.key === key)) rows.splice(Math.min(index, rows.length), 0, item)
  const shown = rows.slice(0, limit)
  const checkable = (t: TodoItem) => !!p.onCompleteRow && !!t.ids?.length
  return (
    <section aria-label={title} className="kq-block">
      <Head title={title} more={Math.max(0, rows.length - limit)} onMore={p.onOpenDay} />
      {shown.length
        ? <ul className="kq-list">{shown.map((t, i) => {
            const done = ticked.has(t.key)
            const people = <People ids={t.owners} members={p.members} />
            const note = done ? 'Done · tap to undo' : t.note
            const words = <span className="kq-row-words"><span className="kq-row-t">{t.title}</span>{note && <span className={`kq-row-note${done ? ' is-quiet' : ''}`}>{note}</span>}</span>
            return (
              <li key={t.key}>{checkable(t)
                ? <button type="button" className={`kq-row is-check${done ? ' is-done' : ''}`} onClick={() => tick(t, i)} aria-pressed={done} aria-label={done ? `${t.title}, done. Tap to undo` : `Mark ${t.title} done`}>
                    <span className="kq-check" aria-hidden="true">{done && <Check strokeWidth={3} />}</span>{words}{people}
                  </button>
                : <button type="button" className="kq-row" onClick={t.onTap} disabled={!t.onTap}>
                    {t.art ? <span className="kq-disc is-job">{t.art}</span> : <span className="kq-ring" aria-hidden="true" />}{words}{people}
                  </button>}
              </li>
            )
          })}</ul>
        : <p className="kq-quiet">Nothing on the list.</p>}
    </section>
  )
}

/** To do: what's late today, the untimed things, then yesterday's leftovers.
 *  A job is guidance, never ticked here: it opens its drawing. */
export function todoItems(p: KioskHomeV1Props, night: boolean): TodoItem[] {
  return [
    ...(night ? [] : jobsNow(p)),
    ...p.weekend.rows.filter((r) => r.open).map((r) => ({ key: r.id, title: r.title, note: night ? undefined : `Was ${clock(r.time)}`, owners: r.owners, ids: [r.id], onTap: () => p.onTapRow(r.id) })),
    ...p.weekend.anytime.map((a) => ({ key: `any-${a.title}`, title: a.title, owners: a.owners, ids: a.ids, onTap: p.onOpenDay })),
    ...(p.weekend.yesterday ?? []).map((y) => ({ key: y.id, title: y.title, note: 'From yesterday', owners: y.owners, ids: [y.id], onTap: () => p.onTapRow(y.id) })),
  ]
}

export function WallPicture({ p, night }: { p: KioskHomeV1Props; night: boolean }) {
  const { lead, rest, dinner } = dayCards(p, night)
  const school = schoolRows(p, night)
  const day = p.weekend.tomorrowLabel || 'Tomorrow'

  // Homework is School's, said once.
  const todo = todoItems(p, night).filter((t) => !school.homework.has(t.title.trim().toLowerCase()))
  const waits = (p.board?.waits.ours ?? []).map((w) => ({ key: w.id, when: w.when ?? '', title: w.title, late: !!w.late, onTap: p.onOpenWork ? () => p.onOpenWork!(w.id) : undefined }))

  const todoBlock = (title: string) => <TodoBlock title={title} todo={todo} p={p} />

  return (
    <div className="kh-home is-picture kq" data-home={night ? 'night' : 'day'}>
      <section className="kq-block is-day" aria-label={night ? `Tomorrow · ${day}` : 'Today'}>
        <Now lead={lead} rest={rest} members={p.members} night={night} onMore={p.onOpenDay} />
      </section>

      {night
        ? todoBlock('Left from today')
        : <section className="kq-block is-dinner" aria-label="Dinner">{dinner && <Dinner c={dinner} />}</section>}

      <section aria-label="School" className="kq-block">
        <Head title={night ? 'School tomorrow' : 'School'} more={Math.max(0, school.rows.length - ROWS)} onMore={p.onOpenSchool} />
        {school.rows.length
          ? <ul className="kq-school">{school.rows.slice(0, ROWS).map((r) => (
              <li key={r.key}><button type="button" onClick={r.onTap} disabled={!r.onTap}>
                {r.icon}<span className={`kq-when${r.late ? ' is-late' : ''}`}>{r.when}</span><span className="kq-school-t">{r.title}</span>
              </button></li>
            ))}</ul>
          : <p className="kq-quiet">Nothing from school.</p>}
      </section>

      {night
        ? <section aria-label="Waiting on us" className="kq-block">
            <Head title="Waiting on us" more={Math.max(0, waits.length - ROWS)} />
            {waits.length
              ? <ul className="kq-list">{waits.slice(0, ROWS).map((l) => (
                  <li key={l.key}><button type="button" className="kq-row" onClick={l.onTap} disabled={!l.onTap}>
                    <span className="kq-row-words"><span className="kq-row-t">{l.title}</span>{l.when && <span className={`kq-row-note${l.late ? '' : ' is-quiet'}`}>{l.when}</span>}</span>
                  </button></li>
                ))}</ul>
              : <p className="kq-quiet">Nobody’s waiting on us.</p>}
          </section>
        : todoBlock('To do')}
    </div>
  )
}
