// The kitchen wall's Home as the picture Today, sized for the wall (Scott,
// 2026-12-04: the illustrated wall "still looks like garbage … fewer, bigger
// blocks, larger text, less app chrome, and content that doesn't sit on top
// of the illustration"; then "shouldn't we just make it look a lot like the
// new today page, just formatted for the specific size of the touch
// screen?").
//
// The canvas draws the sky: the date, the clock, the print and the sun's
// path (times only). This is the paper sheet below it, as on Today:
//
//   The day   what's still to come, left to right like the path. The next
//             one leads: wide, in large type, with how long until it. Dinner
//             is one of the day's things; a birthday or an evening out is
//             marked and never dropped (2026-12-07). Out the door is a card
//             of its own in the morning. After bedtime: tomorrow.
//   To do     what's late today, the untimed things, then what yesterday
//             left (after bedtime: what's left from today)
//   At school and home   a job whose time has come, the kids' specials and
//             bags, school work: one badge each
//   Tomorrow  from the day: tomorrow's first few things
//
// Nothing scrolls: each part shows a fixed few and says how many more. Every
// card, row and badge opens something. Presentation only.
import { createElement, type ReactNode } from 'react'
import { BookOpen, Cake, Clock, DoorOpen, Dumbbell, GraduationCap, Music, Palette, ShoppingBag, Star, Utensils } from 'lucide-react'
import type { FamilyMember } from '@/types/family'
import { itemIcon } from '@/lib/today/itemIcon'
import { stillOnToday } from '@/lib/wall/wallMomentsModel'
import { DINNER_ROW, celebrates, wallDayRows, type WallDayRow } from '@/lib/wall/activity/wallDay'
import { boardAssignments } from '@/lib/wall/activity/wallBoard'
import { dueJobs, type WallJob } from '@/lib/wall/jobs/wallJobs'
import { comicFor } from '@/lib/wall/jobs/jobComics'
import { JobArt } from '../jobs/JobArt'
import type { KioskHomeV1Props } from './KioskHomeV1'
import { Photo } from './KioskStages'

/** Cards across the sheet, the wide one included: four read from across the kitchen. */
const CARDS = 4
/** Rows in each of the lower columns. */
const ROWS = 3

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
  /** "in 40 min", "now", "first thing": the one that leads says when. */
  lead?: string
  icon?: ReactNode
  onTap?: () => void
}

function DayCard({ c, members }: { c: Card; members: FamilyMember[] }) {
  const body = (
    <>
      {c.photo && <span className="kq-card-photo"><Photo url={c.photo} /></span>}
      <span className="kq-card-time">{c.icon}{c.time}{c.lead && <em className="kq-card-lead"> · {c.lead}</em>}</span>
      <span className="kq-card-title">{c.title}</span>
      {c.line && <span className="kq-card-line">{c.line}</span>}
      <People ids={c.owners} members={members} />
    </>
  )
  const cls = `kq-card is-${c.kind}${c.special ? ' is-special' : ''}${c.lead ? ' is-lead' : ''}${c.photo ? ' has-photo' : ''}`
  return (
    <li className={c.lead ? 'is-lead' : c.special ? 'is-special' : undefined}>
      {c.onTap
        ? <button type="button" className={cls} onClick={c.onTap} aria-label={`${c.lead ? `Next, ${c.lead}: ` : ''}${c.title}, ${c.time}`}>{body}</button>
        : <div className={cls}>{body}</div>}
    </li>
  )
}

const rowIcon = (r: WallDayRow) => createElement(celebrates(r.title) ? Cake : r.dinner ? Utensils : itemIcon(r.title) ?? Clock, { 'aria-hidden': true, strokeWidth: 1.8 })

function rowCard(r: WallDayRow, p: KioskHomeV1Props): Card {
  return {
    id: r.id, kind: r.dinner ? 'dinner' : r.kind, time: r.end ? `${clock(r.time)} – ${clock(r.end)}` : clock(r.time), title: r.title, line: r.sub,
    owners: r.owners, special: r.special, icon: rowIcon(r),
    photo: r.dinner ? p.dinner?.imageUrl : null,
    onTap: r.id === DINNER_ROW ? openDinner(p) : () => p.onTapRow(r.id),
  }
}

const openDinner = (p: KioskHomeV1Props) => p.onOpenDinner ?? (p.dinner?.hasRecipe ? p.onOpenRecipe : p.onStartCooking)

/** The first few, but dinner and a marked evening always keep a place. */
function fit(all: Card[]): { cards: Card[]; more: number } {
  const keep = new Set(all.filter((c) => c.lead).slice(0, 1))
  for (const c of all) if (keep.size < CARDS && (c.special || c.kind === 'dinner')) keep.add(c)
  for (const c of all) if (keep.size < CARDS) keep.add(c)
  return { cards: all.filter((c) => keep.has(c)), more: all.length - keep.size }
}

/** The day's cards: what's still to come, the next one leading. Out the
 *  door joins in the morning, ahead of school. What has passed is on the
 *  path; a task whose time passed waits in To do. */
function dayCards(p: KioskHomeV1Props, night: boolean): { cards: Card[]; more: number } {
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
    if (all[0]) all[0] = { ...all[0], lead: 'first thing' }
    return fit(all)
  }
  const left = wallDayRows(p.weekend.rows, { now, members: p.members, dinner: p.dinner, dinnerMin: p.anchors.dinner }).filter((r) => !r.past)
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
  return fit([...door, ...left.map((r) => {
    const c = rowCard(r, p)
    if (r.id !== nextId) return c
    return { ...c, lead: r.startsAt == null ? 'next' : inTime(now, r.startsAt) }
  })])
}

/** Each job once, though it's on both kids' lists. */
function allJobs(p: KioskHomeV1Props): WallJob[] {
  const seen = new Set<string>()
  return (p.jobs?.kids ?? []).flatMap((k) => k.jobs).filter((j) => (seen.has(j.id) ? false : (seen.add(j.id), true)))
}

function specialIcon(special: string) {
  const s = special.toLowerCase()
  if (/art/.test(s)) return Palette
  if (/pe\b|gym|sport/.test(s)) return Dumbbell
  if (/music|band|chorus/.test(s)) return Music
  if (/library|read/.test(s)) return BookOpen
  return Star
}

interface Badge { key: string; disc: ReactNode; discClass?: string; title: string; sub?: string; onTap?: () => void; now?: boolean }

function badges(p: KioskHomeV1Props, night: boolean): Badge[] {
  const out: Badge[] = []
  const jobs = allJobs(p)
  const left = p.weekend.rows.filter(stillOnToday)
  if (!night) {
    const due = dueJobs(jobs, p.now, left.flatMap((r) => (r.startsAt != null ? [r.startsAt] : [])))
    for (const j of due.slice(0, 2)) {
      const comic = comicFor(j)
      const who = j.kidIds.map((id) => p.members.find((m) => m.id === id)).filter((m): m is FamilyMember => !!m).map(first).join(' & ')
      out.push({
        key: `job-${j.id}`, disc: <JobArt picture={j.picture} />, discClass: 'is-job', title: j.title, sub: ['Now', who, j.when].filter(Boolean).join(' · '), now: true,
        onTap: comic && p.onOpenComic ? () => p.onOpenComic!(comic.id) : p.onOpenJobs,
      })
    }
  }
  // Today's specials are over once school is.
  const schoolOver = p.now.getHours() >= 15
  for (const k of p.kids) {
    const special = night ? k.tomorrowSpecial : schoolOver ? null : k.special
    const bag = night ? k.tomorrowBag ?? [] : schoolOver ? [] : k.bag
    if (!special && !bag.length) continue
    out.push({
      key: `kid-${k.member.id}`, disc: createElement(special ? specialIcon(special) : ShoppingBag, { 'aria-hidden': true, strokeWidth: 1.8 }), discClass: 'is-school',
      title: special ? `${first(k.member)} has ${special}` : `${first(k.member)}’s bag`, sub: bag.length ? `In the bag · ${bag.join(', ')}` : night ? 'Special tomorrow' : 'Special today',
      onTap: () => p.onOpenKid(k.member),
    })
  }
  const work = boardAssignments(p.kids)
  if (work.length) {
    const late = work.filter((a) => a.late).length
    out.push({
      key: 'school', disc: <GraduationCap aria-hidden="true" strokeWidth={1.8} />, discClass: 'is-school',
      title: `School · ${work.length} to do`, sub: late ? `${late} late` : work[0].title, onTap: p.onOpenSchool,
    })
  }
  if (!night && jobs.length && !out.some((b) => b.key.startsWith('job-'))) {
    out.push({ key: 'jobs', disc: <JobArt picture={jobs[0].picture} />, discClass: 'is-job', title: `Jobs today · ${jobs.length}`, sub: jobs.slice(0, 2).map((j) => j.title).join(' · '), onTap: p.onOpenJobs })
  }
  return out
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

export function WallPicture({ p, night }: { p: KioskHomeV1Props; night: boolean }) {
  const { cards, more } = dayCards(p, night)
  const day = p.weekend.tomorrowLabel || 'Tomorrow'

  // To do: what's late today, the untimed things, then yesterday's leftovers.
  const todo: { key: string; title: string; note?: string; owners: string[]; onTap?: () => void }[] = [
    ...p.weekend.rows.filter((r) => r.open).map((r) => ({ key: r.id, title: r.title, note: night ? undefined : `Was ${clock(r.time)}`, owners: r.owners, onTap: () => p.onTapRow(r.id) })),
    ...p.weekend.anytime.map((a) => ({ key: `any-${a.title}`, title: a.title, owners: a.owners, onTap: p.onOpenDay })),
    ...(p.weekend.yesterday ?? []).map((y) => ({ key: y.id, title: y.title, note: 'From yesterday', owners: y.owners, onTap: () => p.onTapRow(y.id) })),
  ]
  const home = badges(p, night)
  // The third column: tomorrow by day; after bedtime, who waits on us.
  const later = night
    ? (p.board?.waits.ours ?? []).map((w) => ({ key: w.id, when: w.when ?? '', title: w.title, late: !!w.late, onTap: p.onOpenWork ? () => p.onOpenWork!(w.id) : undefined }))
    : [
        ...(p.tomorrow.outTheDoor ? [{ key: 'door', when: p.tomorrow.outTheDoor, title: 'Out the door', late: false, onTap: p.onOpenDay }] : []),
        ...p.weekend.tomorrow.map((r) => ({ key: r.id, when: clock(r.time), title: r.title, late: false, onTap: () => p.onTapRow(r.id) })),
      ]

  return (
    <div className="kh-home is-picture kq" data-home={night ? 'night' : 'day'}>
      <section className="kq-day" aria-label={night ? `Tomorrow · ${day}` : 'The day'}>
        {/* By day the next thing is the heading; after bedtime the day needs its name. */}
        {night && <Head title={`Tomorrow · ${day}`} more={more} />}
        {cards.length
          ? <ol className={`kq-cards is-${cards.length}`}>{cards.map((c) => <DayCard key={c.id} c={c} members={p.members} />)}
              {!night && more > 0 && <li className="is-more"><button type="button" className="kq-card is-more" onClick={p.onOpenDay} disabled={!p.onOpenDay} aria-label={`${more} more`}><b>+{more}</b>more</button></li>}
            </ol>
          : <p className="kq-quiet is-day">{night ? `Nothing on the clock ${day === 'Tomorrow' ? 'tomorrow' : `on ${day}`}.` : 'Nothing else on the clock today.'}</p>}
      </section>

      <div className="kq-lower">
        <section aria-label={night ? 'Left from today' : 'To do'}>
          <Head title={night ? 'Left from today' : 'To do'} more={Math.max(0, todo.length - ROWS)} onMore={p.onOpenDay} />
          {todo.length
            ? <ul className="kq-list">{todo.slice(0, ROWS).map((t) => (
                <li key={t.key}><button type="button" className="kq-row" onClick={t.onTap} disabled={!t.onTap}>
                  <span className="kq-ring" aria-hidden="true" /><span className="kq-row-words"><span className="kq-row-t">{t.title}</span>{t.note && <span className="kq-row-note">{t.note}</span>}</span><People ids={t.owners} members={p.members} />
                </button></li>
              ))}</ul>
            : <p className="kq-quiet">Nothing on the list.</p>}
        </section>

        <section aria-label={night ? 'At school and home tomorrow' : 'At school and home'}>
          <Head title="At school and home" more={Math.max(0, home.length - ROWS)} />
          {home.length
            ? <ul className="kq-list">{home.slice(0, ROWS).map((b) => (
                <li key={b.key}><button type="button" className={`kq-badge${b.now ? ' is-now' : ''}`} onClick={b.onTap} disabled={!b.onTap}>
                  <span className={`kq-disc ${b.discClass ?? ''}`}>{b.disc}</span>
                  <span className="kq-badge-words"><span className="kq-badge-t">{b.title}</span>{b.sub && <span className="kq-badge-s">{b.sub}</span>}</span>
                </button></li>
              ))}</ul>
            : <p className="kq-quiet">Nothing special {night ? 'tomorrow' : 'today'}.</p>}
        </section>

        <section aria-label={night ? 'Waiting on us' : `Tomorrow · ${day}`}>
          <Head title={night ? 'Waiting on us' : `Tomorrow · ${day}`} more={Math.max(0, later.length - ROWS)} />
          {later.length
            ? <ul className="kq-list">{later.slice(0, ROWS).map((l) => (
                <li key={l.key}><button type="button" className="kq-row" onClick={l.onTap} disabled={!l.onTap}>
                  <span className={`kq-when${l.late ? ' is-late' : ''}`}>{l.when}</span><span className="kq-row-t">{l.title}</span>
                </button></li>
              ))}</ul>
            : <p className="kq-quiet">{night ? 'Nobody’s waiting on us.' : 'Nothing on the clock yet.'}</p>}
        </section>
      </div>
    </div>
  )
}
