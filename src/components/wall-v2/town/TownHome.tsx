// The kitchen wall's Home as the family's town (Scott, 2026-12-16: "i want it
// to look similar to the town, but focused on family things"; "all the
// buildings" show; school work leads). Left, the painted town: a lit room has
// something for the family, and a building opens into its rooms. On its lawn,
// the next thing and tonight's dinner. Right, School until it's ticked, then
// To do. Everything else (dinner, recipes, cooking, jobs, lists, lights, the
// mic) stays on the bar below. Presentation only.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Check } from 'lucide-react'
import type { FamilyMember } from '@/types/family'
import { type Box, type TownBuilding } from '@/lib/town/places'
import { useTown } from '@/hooks/useTown'
import { inBuilding, isHot, type TownNote } from '@/lib/town/townNotes'
import { schoolTodo, type DigestLine, type SchoolTodo } from '@/lib/wall/school/schoolTodo'
import type { KioskHomeV1Props } from '../activity/kioskHomeTypes'
import { TICK_HOLD_MS, TodoBlock, dayCards, kidDayLine, todoItems } from '../activity/WallPicture'

const first = (m: Pick<FamilyMember, 'name'>) => m.name.split(' ')[0]

/** The picture: the town's own 1200 × 800 at 1290 wide, 70 down, on 1290 × 940. */
const PIC = { w: 1290, h: 940, k: 1290 / 1200, top: 70 }
const on = ([x, y, w, h]: Box): Box => [x * PIC.k, y * PIC.k + PIC.top, w * PIC.k, h * PIC.k]
const px = (n: number) => `calc(${Math.round(n * 10) / 10} * var(--p))`
const boxCss = ([x, y, w, h]: Box): CSSProperties => ({ left: px(x), top: px(y), width: px(w), height: px(h) })

/** Where each name sits, in the picture's own units: over its roof. */
const SIGN: Record<string, [number, number]> = { station: [205, 196], school: [680, 170], bank: [1032, 196], clinic: [1010, 360], park: [235, 372], home: [598, 394], stacks: [1050, 498], shops: [182, 500] }

/** The most school items listed (fewer when they don't fit whole), and to-dos under them. */
const SCHOOL_ROWS = 8
const TODO_ROWS = 2

function sign(b: TownBuilding, notes: TownNote[], school: SchoolTodo[], bad: boolean, dinner: string | null): { text: string | null; hot: boolean } {
  if (b.id === 'school') {
    const soon = school.filter((s) => s.group === 'Tomorrow' || s.group === 'Today').length
    if (soon) return { text: `${soon} by ${school.some((s) => s.group === 'Tomorrow') ? 'tomorrow' : 'tonight'}`, hot: true }
    const open = school.filter((s) => s.group !== 'Also in the digest').length
    return open ? { text: `${open} still open`, hot: true } : bad ? { text: 'No digest', hot: true } : { text: 'All done', hot: false }
  }
  const n = inBuilding(notes, b.id).filter(isHot).length
  if (n) return { text: b.id === 'home' ? `${n} to do` : `${n} this week`, hot: true }
  return { text: b.id === 'home' ? dinner : null, hot: false }
}

function SchoolList({ p, rows, digest, night }: { p: KioskHomeV1Props; rows: SchoolTodo[]; digest: DigestLine | null; night: boolean }) {
  const bags = kidDayLine(p, night)
  // Ticked here: it stays, marked, long enough to be taken back, even after
  // the wall has re-read its list without it.
  const [ticked, setTicked] = useState<ReadonlyMap<string, { row: SchoolTodo; index: number }>>(new Map())
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  useEffect(() => () => { for (const t of timers.current.values()) clearTimeout(t) }, [])
  const drop = (k: string) => { clearTimeout(timers.current.get(k)); timers.current.delete(k); setTicked((m) => { const n = new Map(m); n.delete(k); return n }) }
  const flip = (k: string, row: SchoolTodo, index: number, write: (done: boolean) => void) => {
    if (ticked.has(k)) { drop(k); write(false); return }
    // Every tick on a row holds the row, so the first is still there for the second.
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
  // Whole rows only: one that would be cut off is counted in "more" instead.
  const box = useRef<HTMLElement>(null)
  const [fits, setFits] = useState(SCHOOL_ROWS)
  const sizeKey = `${digest?.text ?? ''}|${bags?.text ?? ''}|${all.map((r) => `${r.key}:${r.note}:${r.group}`).join('|')}`
  const [sized, setSized] = useState(sizeKey)
  if (sized !== sizeKey) { setSized(sizeKey); setFits(SCHOOL_ROWS) }
  useLayoutEffect(() => {
    const b = box.current
    if (b && fits > 1 && b.scrollHeight > b.clientHeight + 2) setFits(Math.min(fits, all.length) - 1)
  })
  const shown = all.slice(0, fits)
  const more = all.length - shown.length
  return (
    <section ref={box} className="th-school" aria-label="School">
      <div className="th-head">
        <h2>School</h2>
        {digest && !digest.bad && <span className="th-digest">{digest.text}</span>}
      </div>
      {digest?.bad && <p className="th-bad" role="status">{digest.text}</p>}
      {bags && <p className="th-bags"><b>{bags.when}</b> {bags.text}</p>}
      {shown.map((r, i) => {
        const single = `${r.key}:all`
        const done = r.kids.length ? r.kids.every((k) => ticked.has(`${r.key}:${k.member.id}`)) : ticked.has(single)
        const words = <span className="th-words"><b>{r.title}</b>{r.note && <small>{r.note}</small>}</span>
        return (
          <div key={r.key}>
            {shown[i - 1]?.group !== r.group && <h3 className={r.group === 'Still open' ? 'is-late' : ''}>{r.group}</h3>}
            <div className={`th-row${done ? ' is-done' : ''}`}>
              {r.kids.length > 0 && p.onKidDone ? (<>
                {words}
                {r.kids.map(({ member, taskId }) => {
                  const k = `${r.key}:${member.id}`, yes = ticked.has(k)
                  return (
                    <button key={member.id} type="button" className={`th-kid${yes ? ' is-on' : ''}`} style={{ '--c': member.color || '#2463b8' } as CSSProperties} aria-pressed={yes}
                      aria-label={yes ? `${first(member)}: ${r.title}, done. Tap to undo` : `${first(member)}: mark ${r.title} done`} onClick={() => flip(k, r, i, (d) => p.onKidDone!(taskId, member.id, d))}>
                      {yes ? <Check aria-hidden="true" strokeWidth={3.2} /> : first(member)[0]}
                    </button>
                  )
                })}
              </>) : (r.ids.length || r.kids.length) && p.onCompleteRow ? (
                <button type="button" className="th-tick" aria-pressed={done} aria-label={done ? `${r.title}, done. Tap to undo` : `Mark ${r.title} done`}
                  onClick={() => flip(single, r, i, (d) => [...new Set([...r.ids, ...r.kids.map((k) => k.taskId)])].forEach((id, n) => (d ? p.onCompleteRow! : p.onUndoRow ?? (() => {}))(`task-${id}`, n ? undefined : r.title)))}>
                  <span className={`th-ring${done ? ' is-on' : ''}`} aria-hidden="true">{done && <Check strokeWidth={3.2} />}</span>{words}
                </button>
              ) : words}
            </div>
          </div>
        )
      })}
      {!all.length && <p className="th-quiet">{digest?.bad ? 'Nothing from before is still open.' : 'All done. Nothing is due.'}</p>}
      {more > 0 && <button type="button" className="th-more" onClick={p.onOpenSchool} disabled={!p.onOpenSchool}>{more} more</button>}
    </section>
  )
}

export function TownHome({ p, night }: { p: KioskHomeV1Props; night: boolean }) {
  const { notes, digest, onOpen } = p.town!
  const town = useTown().buildings
  const { lead, rest, dinner } = dayCards(p, night)
  const school = schoolTodo({ kids: p.kids, notes, ahead: p.board?.school ?? [], loose: p.schoolLoose, now: p.now })
  const big = lead ?? rest[0] ?? null
  const then = rest.find((c) => c !== big)
  const planned = dinner && dinner.id !== 'no-dinner'
  const lit = new Set(notes.filter(isHot).map((n) => n.place))
  if (planned) lit.add('kitchen')
  if (school.length) lit.add('school')
  // School's own are School's, said once.
  const ids = new Set(school.flatMap((s) => [...s.ids, ...s.kids.map((k) => k.taskId)]).map((id) => `task-${id}`))
  const names = new Set(school.map((s) => s.title.trim().toLowerCase()))
  const todo = todoItems(p, night).filter((t) => !names.has(t.title.trim().toLowerCase()) && !(t.ids ?? []).some((id) => ids.has(id)))
  return (
    <div className="th" data-home={night ? 'night' : 'day'}>
      <section className="th-town" aria-label="The town">
        {town.flatMap((b) => b.rooms).filter((r) => lit.has(r.id)).map((r) => {
          const b = on(r.light)
          return <span key={r.id} data-lit={r.id} className="th-lit" aria-hidden="true" style={{ ...boxCss(b), backgroundPosition: `${px(-b[0])} ${px(-b[1])}` }} />
        })}
        {town.map((b) => {
          const s = sign(b, notes, school, !!digest?.bad, planned ? `Dinner at ${dinner!.time}` : null)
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
              ? <><small>{big.lead === 'now' ? 'Now' : 'Next'}, {big.time}{big.lead && !['now', 'next'].includes(big.lead) && <em>{big.lead}</em>}</small><b>{big.title}</b><small>{[big.line, then && `Then ${then.time}, ${then.title}`].filter(Boolean).join('. ') || ' '}</small></>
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
      <div className="th-side">
        <SchoolList p={p} rows={school} digest={digest} night={night} />
        <div className="th-todo"><TodoBlock title={night ? 'Left from today' : 'To do'} todo={todo} p={p} limit={TODO_ROWS} /></div>
      </div>
    </div>
  )
}
