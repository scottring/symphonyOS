// The kitchen wall's Overview, its resting screen (Scott, 2026-12-17: "Home
// should be called Overview"; Home is the house in the middle of the town).
// Left, the painted town: a lit room has something for the family, and a
// building opens. On its lawn, the next thing and tonight's dinner. Right,
// three lists, each thing once: School (due or late, and not ticked), the rest
// of today, and what's coming up. Everything else (recipes, cooking, jobs,
// lists, lights, the mic) stays on the bar below. Presentation only.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Check, ChevronRight } from 'lucide-react'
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

/** The picture: the town's own 1200 × 800 at 1290 wide, 70 down, on 1290 × 940. */
const PIC = { w: 1290, h: 940, k: 1290 / 1200, top: 70 }
const on = ([x, y, w, h]: Box): Box => [x * PIC.k, y * PIC.k + PIC.top, w * PIC.k, h * PIC.k]
const px = (n: number) => `calc(${Math.round(n * 10) / 10} * var(--p))`
const boxCss = ([x, y, w, h]: Box): CSSProperties => ({ left: px(x), top: px(y), width: px(w), height: px(h) })

/** Where each name sits, in the picture's own units: over its roof. */
const SIGN: Record<string, [number, number]> = { station: [205, 196], school: [680, 170], bank: [1032, 196], clinic: [1010, 360], park: [235, 372], home: [598, 394], stacks: [1050, 498], shops: [182, 500] }

/** The most each list shows. When they don't all fit whole, the days ahead
 *  give way first, then school's extra rows, then today; the heading counts
 *  the rest. */
const MOST = { school: 6, today: 7, ahead: 6 }
const LEAST = { school: 2, today: 3, ahead: 2 }
type Caps = typeof MOST

function sign(b: TownBuilding, notes: TownNote[], due: number, bad: boolean, dinner: string | null): { text: string | null; hot: boolean } {
  if (b.id === 'school') return due ? { text: `${due} to do`, hot: true } : bad ? { text: 'No digest', hot: true } : { text: 'All done', hot: false }
  const mine = inBuilding(notes, b.id).filter(isHot)
  const today = mine.filter((n) => n.when === 'today').length
  if (today) return { text: `${today} today`, hot: true }
  if (mine.length) return { text: `${mine.length} this week`, hot: true }
  return { text: b.id === 'home' ? dinner : null, hot: false }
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

function DayList({ title, empty, p, ticks, cap }: { title: string; empty: string; p: KioskHomeV1Props; ticks: Ticks<OverviewRow>; cap: number }) {
  const { all, ticked, flip } = ticks
  return (
    <section aria-label={title}>
      <Head title={title} more={Math.max(0, all.length - cap)} onOpen={p.onOpenDay} />
      {all.slice(0, cap).map((r, i) => {
        const done = ticked.has(r.key)
        const who = r.owners.map((id) => p.members.find((m) => m.id === id)).filter((m): m is FamilyMember => !!m).map(first).filter((n) => !r.title.includes(n)).join(' and ')
        const note = [r.note, who].filter(Boolean).join(', ')
        const words = <><b>{r.title}</b>{note && <small className={r.late ? 'is-late' : ''}>{note}</small>}</>
        const open = r.open ?? r.ids[0]
        const onOpen = !open ? undefined : open.startsWith('task-') && p.onOpenWork ? () => p.onOpenWork!(open.slice(5)) : () => p.onTapRow(open)
        return (
          <div key={r.key} className={`th-row${done ? ' is-done' : ''}`}>
            {r.time && <span className="th-time">{r.time}</span>}
            {onOpen ? <button type="button" className="th-words" onClick={onOpen}>{words}</button> : <span className="th-words">{words}</span>}
            {r.ids.length > 0 && p.onCompleteRow && (
              <Ring done={done} label={done ? `${r.title}, done. Tap to undo` : `Mark ${r.title} done`}
                onClick={() => flip(r.key, r, i, (d) => r.ids.forEach((id, n) => (d ? p.onCompleteRow! : p.onUndoRow ?? (() => {}))(id, n ? undefined : r.title)))} />
            )}
          </div>
        )
      })}
      {!all.length && <p className="th-quiet">{empty}</p>}
    </section>
  )
}

export function TownHome({ p, night }: { p: KioskHomeV1Props; night: boolean }) {
  const { notes, digest, onOpen, today, ahead, done } = p.town!
  const town = useTown().buildings
  const { lead, rest, dinner } = dayCards(p, night)
  const school = schoolTodo({ kids: p.kids, notes, ahead: p.board?.school ?? [], loose: p.schoolLoose, now: p.now })
  // What leads, and who carries it. Something under way while dinner is on
  // leads too: the day cards leave it out.
  const card = lead ?? rest[0] ?? null
  const led = card ? today.find((r) => r.ids.includes(card.id) || r.key === card.id) : night ? undefined : today.find((r) => r.time)
  const big = card ? { ...card, owners: led?.owners ?? card.owners } : led ? { id: led.key, lead: 'now', time: led.time!, title: led.title, owners: led.owners, line: null, onTap: () => p.onTapRow(led.open ?? led.key) } : null
  const planned = dinner && dinner.id !== 'no-dinner'
  const lit = new Set(notes.filter(isHot).map((n) => n.place))
  if (planned) lit.add('kitchen')
  if (school.length) lit.add('school')
  const due = schoolDue(school, p, done)
  const owed = due.filter((r) => r.kids.length || r.ids.length).length
  // Each thing once: School's own are School's, and what leads is on the lawn.
  const ids = new Set(school.flatMap((s) => [...s.ids, ...s.kids.map((k) => k.taskId)]).map((id) => `task-${id}`))
  const names = new Set(school.map((s) => s.title.trim().toLowerCase()))
  const schools = (r: OverviewRow) => ids.has(r.key) || (r.ids.length > 0 && r.ids.every((id) => ids.has(id))) || names.has(r.title.trim().toLowerCase())
  const coming = ahead.filter((r) => !schools(r) && r.key !== big?.id)
  const inTown = notes.filter((n) => !ids.has(`task-${n.id}`))
  // Nothing left today: the lawn says what's next, whatever day it is.
  const nextUp = big ? null : coming.find((r) => /\d/.test(r.time ?? '')) ?? null
  const who = (owners: string[]) => owners.map((id) => p.members.find((m) => m.id === id)).filter((m): m is FamilyMember => !!m).map(first).join(' and ')
  const schoolTicks = useTicks(due)
  const todayTicks = useTicks(today.filter((r) => !schools(r) && r !== led))
  const aheadTicks = useTicks(coming.filter((r) => r !== nextUp))
  // Whole rows only: what doesn't fit is counted in its heading.
  const box = useRef<HTMLDivElement>(null)
  const [caps, setCaps] = useState<Caps>(MOST)
  const sizeKey = [digest?.bad, ...[...schoolTicks.all, ...todayTicks.all, ...aheadTicks.all].map((r) => `${r.key}:${r.note}`), schoolTicks.all.length, todayTicks.all.length].join('|')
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
          return <span key={r.id} data-lit={r.id} className="th-lit" aria-hidden="true" style={{ ...boxCss(b), backgroundPosition: `${px(-b[0])} ${px(-b[1])}` }} />
        })}
        {town.map((b) => {
          const s = sign(b, inTown, owed, !!digest?.bad, planned ? `Dinner at ${dinner!.time}` : null)
          const [x, y] = SIGN[b.id]
          return (
            <button key={b.id} type="button" className="th-building" style={boxCss(on(b.outline))} onClick={() => onOpen(b.id)} aria-label={`${b.name}${s.text ? `, ${s.text}` : ''}`}>
              <span className={`th-sign${s.hot ? ' is-hot' : ''}`} style={{ left: px((x - b.outline[0]) * PIC.k), top: px((y - b.outline[1]) * PIC.k) }}>{b.name}{s.text && <small>{s.text}</small>}</span>
            </button>
          )
        })}
        <div className="th-cards">
          <button type="button" className="th-card" onClick={big?.onTap ?? p.onOpenDay} disabled={!big?.onTap && !p.onOpenDay}>
            {big
              ? <><small>{big.lead === 'now' ? 'Now' : 'Next'}, {big.time}{big.lead && !['now', 'next'].includes(big.lead) && <em>{big.lead}</em>}</small><b>{big.title}</b><small>{[who(big.owners), big.line?.split('\n')[0]].filter(Boolean).join(', ') || ' '}</small></>
              : nextUp
                ? <><small>Next, {nextUp.time}</small><b>{nextUp.title}</b></>
                : <><small>{night ? 'Tomorrow' : 'Today'}</small><b>{night ? 'Nothing on the clock' : 'Nothing else today'}</b></>}
          </button>
          {dinner && (
            <button type="button" className={`th-card${dinner.photo ? ' has-photo' : ''}`} onClick={dinner.onTap} disabled={!dinner.onTap} aria-label={`Dinner, ${dinner.title}, ${dinner.time}`}>
              {dinner.photo && <img src={dinner.photo} alt="" />}
              <span><small>Dinner, {dinner.time}</small><b>{dinner.title}</b></span>
            </button>
          )}
        </div>
      </section>
      <div ref={box} className="th-side">
        <SchoolList p={p} ticks={schoolTicks} later={school.length - due.length} cap={caps.school} digest={digest} night={night} />
        <DayList title={night ? 'Left from today' : 'Today'} empty={big && !night ? 'Nothing else today.' : 'Nothing left today.'} p={p} ticks={todayTicks} cap={caps.today} />
        <DayList title="Coming up" empty="Nothing in the next week." p={p} ticks={aheadTicks} cap={caps.ahead} />
      </div>
    </div>
  )
}
