import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Circle, GraduationCap, Map, Undo2, Users } from 'lucide-react'
import type { SchoolTodo } from '@/lib/wall/school/schoolTodo'
import type { KioskHomeV1Props } from '../activity/kioskHomeTypes'
import { HOUSEHOLD_ID } from '../wallEventAttribution'

const PAGE = 6

/** Only the existing wall lists. Family events stay on the calendar and
 * school work keeps its per-child attribution. */
export function FamilyBoard({ p, school, night, showTown }: {
  p: KioskHomeV1Props
  school: SchoolTodo[]
  night: boolean
  showTown: () => void
}) {
  const [page, setPage] = useState(0)
  const [filter, setFilter] = useState('')
  const select = (value: string) => { setFilter(value); setPage(0) }
  // A kitchen screen should return to the whole household for the next person.
  useEffect(() => {
    if (!filter && !page) return
    const timer = window.setTimeout(() => { setFilter(''); setPage(0) }, 90_000)
    return () => window.clearTimeout(timer)
  }, [filter, page])
  const { todo, notes, onOpen } = p.town!
  // Only offer undo after the wall has actually dropped the item.
  const [last, setLast] = useState<{ id: string; title: string } | null>(null)
  const canUndo = last && !todo.some((r) => r.ids.includes(last.id))
  useEffect(() => {
    if (!last) return
    const timer = window.setTimeout(() => setLast(null), canUndo ? 15_000 : 30_000)
    return () => window.clearTimeout(timer)
  }, [last, canUndo])
  const house = todo.map((r) => ({
    key: 'home-' + r.key, title: r.title, when: r.at != null
      ? (r.late ? 'Was ' : '') + new Date(r.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
      : r.time || r.note || 'Anytime',
    late: r.late, owners: r.owners, at: r.at,
    checkId: r.ids.length === 1 && /^(task|routine)-/.test(r.ids[0]) ? r.ids[0] : null,
    open: () => {
      // The title opens detail. Only a separate, explicit check can complete work.
      if (r.ids.length === 1 && r.ids[0].startsWith('task-') && p.onOpenWork) p.onOpenWork(r.ids[0].slice(5))
      else onOpen('home')
    },
  }))
  const homework = school.filter((r) => r.kids.length || r.ids.length).map((r) => ({
    key: 'school-' + r.key, title: r.title, checkId: null,
    ahead: r.group === 'Tomorrow' || r.group === 'Coming up',
    when: r.note || (r.group === 'Still open' ? 'Overdue' : r.group),
    late: r.group === 'Still open',
    owners: r.kids.length ? r.kids.map((k) => k.member.id)
      : r.ids.flatMap((id) => p.schoolLoose?.find((t) => t.id === id)?.owners
        ?? notes.find((n) => n.id === id)?.owners ?? []),
    open: () => {
      if (!r.kids.length && r.ids.length === 1 && p.onOpenWork) p.onOpenWork(r.ids[0])
      else onOpen('school')
    },
  }))
  const owner = (id: string) => p.members.find((m) => m.id === id)?.name.trim().split(/\s+/)[0]
  // Keep school deadlines and late work visible before evening chores.
  const soon = (r: typeof house[number]) => r.at != null && r.at <= p.now.getTime() + 2 * 3_600_000
  const rows = [
    ...house.filter(soon), ...homework.filter((r) => !r.ahead),
    ...house.filter((r) => r.at == null && r.late),
    ...house.filter((r) => r.at != null && !soon(r)),
    ...house.filter((r) => r.at == null && !r.late), ...homework.filter((r) => r.ahead),
  ]
    .map((row) => {
      const ids = [...new Set(row.owners)].filter((id) => id !== HOUSEHOLD_ID)
      const names = ids.map((id) => owner(id) || 'Unknown')
      return { ...row, ids, who: names.join(' & ') || 'Unassigned', needsOwner: !ids.length }
    })
  const check = (id: string, title: string) => {
    setLast({ id, title })
    p.onCompleteRow?.(id, title)
  }
  const unassigned = rows.filter((r) => r.needsOwner).length
  const visible = !filter ? rows : rows.filter((r) => filter === 'unassigned' ? r.needsOwner : r.ids.includes(filter))
  const pages = Math.ceil(visible.length / PAGE)
  const current = Math.max(0, Math.min(page, pages - 1))
  return (
    <section className="fb" aria-label="Family responsibilities">
      <header>
        <h2>{night ? 'Still open' : 'Family to-dos'}</h2>
        <span className="fb-count" aria-live="polite">{visible.length}</span>
        <select aria-label="Show responsibilities for" value={filter} onChange={(e) => select(e.target.value)}>
          <option value="">Everyone</option>
          {p.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          <option value="unassigned">Unassigned</option>
        </select>
        {!filter && unassigned > 0 && (
          <button type="button" className="fb-gap" onClick={() => select('unassigned')}>{unassigned} unassigned</button>
        )}
        {filter && <button type="button" onClick={() => select('')}>Show all</button>}
        <button type="button" className="fb-town" onClick={showTown}><Map aria-hidden />Town</button>
      </header>
      {!visible.length && <p className="fb-empty">{filter ? 'No open items for this selection.' : 'No open tasks or chores on this board.'}</p>}
      <ul>
        {visible.slice(current * PAGE, (current + 1) * PAGE).map((r) => (
          <li key={r.key}>
            {r.checkId && p.onCompleteRow && p.onUndoRow ? (
              <button type="button" className="fb-check" aria-label={'Mark ' + r.title + ' done'}
                onClick={() => check(r.checkId!, r.title)}><Circle aria-hidden /></button>
            ) : (
              <span className="fb-check" aria-hidden>{'ahead' in r && <GraduationCap />}</span>
            )}
            <button type="button" className="fb-row" onClick={r.open}>
              <span className={r.late ? 'fb-late' : ''}>{r.when}</span>
              <b>{r.title}</b>
              <span className={r.needsOwner ? 'fb-owner fb-gap' : 'fb-owner'}>{r.who}</span>
              <ChevronRight aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <footer>
        {last && canUndo ? (
          <button type="button" className="fb-undo" onClick={() => {
            p.onUndoRow?.(last.id, last.title)
            setLast(null)
          }}><Undo2 aria-hidden />Undo <span>{last.title}</span></button>
        ) : <button type="button" onClick={() => onOpen('home')}><Users aria-hidden />Household list</button>}
        <button type="button" onClick={() => onOpen('school')}>School<ChevronRight aria-hidden /></button>
        {p.onOpenJobs && p.jobs?.kids.some((kid) => kid.jobs.length) && (
          <button type="button" onClick={p.onOpenJobs}>Kids’ chores<ChevronRight aria-hidden /></button>
        )}
        {pages > 1 && <div className="fb-pages">
          <button type="button" aria-label="Previous responsibilities" disabled={!current} onClick={() => setPage(current - 1)}><ChevronLeft /></button>
          <span aria-live="polite">{current + 1} of {pages}</span>
          <button type="button" aria-label="Next responsibilities" disabled={current + 1 === pages} onClick={() => setPage(current + 1)}><ChevronRight /></button>
        </div>}
      </footer>
    </section>
  )
}
