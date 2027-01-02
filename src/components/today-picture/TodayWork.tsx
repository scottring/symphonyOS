import { isSchoolPickup } from '@/lib/today/noSchool'
import { useEffect, useState } from 'react'
import type { TimelineItem } from '@/types/timeline'
import type { AgendaEntry } from '@/lib/today/agenda'
import type { RoutineClash } from '@/lib/today/routineClash'
import { displayTitle } from '@/lib/today/displayTitle'
import { lateWords } from '@/lib/today/late'
import { sayClock } from '@/lib/today/daySentence'
import { formatTimeLong } from '@/lib/timeUtils'
import { useBoardVisibility } from '@/hooks/useBoardVisibility'
import { boardIdentity } from '@/lib/wall/activity/boardVisibility'
import { DOMAINS } from '@/lib/domains'
import { isPrivate, narrowed, NO_FILTER, shows, toggleArea, type PageFilter } from '@/lib/today/pageFilter'
import type { TodayPictureProps } from './TodayPicture'
import { TodoList } from './TodoList'

const owners = (item: TimelineItem) => [...new Set([
  ...(item.assignedTo ? [item.assignedTo] : []),
  ...(item.owners ?? item.originalTask?.assignedToAll ?? item.originalRoutine?.assigned_to_all ?? []),
])]
const privateWork = (i: TimelineItem) => isPrivate(i.context)
const needsOwner = (i: TimelineItem) => !owners(i).length && !privateWork(i)
/** Late work in full view; the rest folds under it, counted. */
const LATE_SHOWN = 5
const identity = (item: TimelineItem) => boardIdentity('home', [item.id], owners(item))!

export function TodayWork({ page, timed, clashes, overlaps, filter, onFilter }: {
  page: TodayPictureProps
  timed: AgendaEntry[]
  clashes: Map<string, RoutineClash>
  overlaps: Map<string, { minutes: number; with: string }>
  /** The whole page's, kept by TodayPicture. */
  filter: PageFilter
  onFilter: (next: PageFilter) => void
}) {
  const { userId, meId, members = [], viewedDate, isToday, peopleOf, onSelect, onToggleDone, onSkipRoutine } = page
  const { stateFor, choose, recent, temporary, clearRecent } = useBoardVisibility(userId ?? undefined, viewedDate, 'today')
  const [review, setReview] = useState(false)
  // Keep the most recent tick where the user tapped it, only once the
  // updated list confirms completion. A failed save must never show as done.
  const [lastTick, setLastTick] = useState<string | null>(null)
  useEffect(() => {
    if (!lastTick) return
    const timer = window.setTimeout(() => setLastTick(null), 10_000)
    return () => window.clearTimeout(timer)
  }, [lastTick])
  const select = (next: PageFilter) => {
    onFilter(next)
    clearRecent()
    setLastTick(null)
  }
  const tick = (item: TimelineItem) => {
    clearRecent()
    setLastTick(item.completed ? null : identity(item))
    onToggleDone(item)
  }
  const times = new Map(timed.map(e => [e.item.id, e]))
  const work = [...timed.map(e => e.item), ...page.todo.filter(i => !times.has(i.id) && i.type !== 'event')]
  const hidden = work.filter(i => isToday && !i.completed && !i.skipped && stateFor(identity(i)) !== 'visible')
  const reviewing = review && hidden.length > 0
  const notice = hidden.find(i => identity(i) === recent)
  const ownerLabel = (item: TimelineItem) => {
    const ids = owners(item)
    if (!ids.length) return privateWork(item) ? 'You' : 'Unassigned'
    return ids.map(id => id === meId ? 'You' : (members.find(m => m.id === id) ?? peopleOf(item).find(m => m.id === id))?.name.split(' ')[0] || 'Unknown').join(' & ')
  }
  const visible = work.filter(i => {
    return !hidden.includes(i) && shows({ owners: owners(i), context: i.context }, filter, meId)
  })
  const left = visible.filter(i => !i.completed && !i.skipped)
  const unassigned = left.filter(needsOwner).length
  const pendingFold = visible.find(i => i.completed && !i.skipped && identity(i) === lastTick)
  const rows = pendingFold ? visible.filter(i => i === pendingFold || (!i.completed && !i.skipped)) : left
  const late = (i: TimelineItem) => isToday && !times.has(i.id) && i.originalTask ? lateWords(i.originalTask, viewedDate) : null
  const lateRows = rows.filter(late)
  const dayRows = rows.filter(i => !late(i))
  const done = visible.filter(i => i.completed && !i.skipped && i !== pendingFold)
  const skipped = visible.filter(i => i.skipped)
  const details = (i: TimelineItem) => {
    const time = times.get(i.id)
    const warning = page.checkSchoolPickup && i.type === 'task' && !i.completed && !i.skipped &&
      (time || i.originalTask?.scheduledFor) && isSchoolPickup(i.title)
      ? <span className="tp-stop-warn">No school · Check pickup</span> : null
    const was = late(i)
    if (!time) return was ? <>{warning}<span className="tp-late">{was}</span></> : warning
    const clash = clashes.get(i.id)
    const overlap = overlaps.get(i.id)
    return <>
      {warning}
      <span className="tp-todo-sub">{formatTimeLong(time.start)}{time.hasEnd && ' – ' + formatTimeLong(time.end)}{i.location && ' · ' + i.location}</span>
      {i.subtitle && <span className="tp-todo-sub">{i.subtitle}</span>}
      {clash?.same ? <span className="tp-todo-sub">Today’s {clash.with} counts as this</span>
        : clash ? <span className="tp-stop-warn">Clashes with {clash.with}, {sayClock(clash.start)} to {sayClock(clash.end)}</span>
        : overlap && <span className="tp-stop-warn">Overlaps {overlap.with} by {overlap.minutes} min</span>}
    </>
  }
  const shared = { actionsFor: page.actionsFor, peopleOf, ownerLabel, onSelect, onToggleDone: tick, details }
  const hide = isToday ? (i: TimelineItem) => { setReview(false); setLastTick(null); choose(identity(i), 'today') } : undefined
  const undo = (i: TimelineItem) => <button className="tp-undo" type="button" aria-label={'Undo completing ' + displayTitle(i.title)} onClick={() => tick(i)}>Undo</button>
  return <section className="tp-work" aria-labelledby="tp-todo">
    <div className="tp-work-bar">
      <h2 id="tp-todo" className="tp-h2">{reviewing ? 'Hidden here' : 'To do'}</h2>
      <span className="tp-number" aria-live="polite">{reviewing ? hidden.length : left.filter(i => !late(i)).length}</span>
      {!reviewing && members.length > 0 && <select aria-label="Show responsibilities for" value={filter.who} onChange={e => select({ ...filter, who: e.target.value })}>
        <option value="">Everyone</option>
        {members.map(m => <option value={m.id} key={m.id}>{m.id === meId ? 'You' : m.name}</option>)}
        <option value="unassigned">Unassigned</option>
      </select>}
      {!reviewing && <span className="tp-areas" role="group" aria-label="Show areas">
        {DOMAINS.map(d => <button key={d.id} type="button" aria-pressed={filter.areas.includes(d.id)} onClick={() => select(toggleArea(filter, d.id))}>{d.label}</button>)}
      </span>}
      {!reviewing && (narrowed(filter)
        ? <button type="button" onClick={() => select(NO_FILTER)}>Show all</button>
        : unassigned > 0 && members.length > 1 && <button type="button" className="tp-gap" onClick={() => select({ ...filter, who: 'unassigned' })}>{unassigned} unassigned</button>)}
      {!!hidden.length && <button className="tp-review" type="button" onClick={() => { setReview(!reviewing); clearRecent(); setLastTick(null) }}>
        {reviewing ? 'Back to to-dos' : hidden.length + ' hidden'}
      </button>}
    </div>
    {reviewing ? <>
      <p className="tp-quiet">Hidden on this device. The work stays on your lists.</p>
      {hidden.map(i => {
        const id = identity(i)
        const kept = stateFor(id) === 'kept'
        return <div className="tp-restore" key={id}>
          <div><strong>{displayTitle(i.title)}</strong><small>{ownerLabel(i)} · {temporary ? 'This view only' : kept ? 'Until restored' : 'Today only'}</small></div>
          {!kept && !temporary && i.type !== 'routine-collection' && <button type="button" onClick={() => choose(id, 'keep')}>Keep hidden</button>}
          <button type="button" aria-label={'Show ' + i.title} onClick={() => { choose(id, 'restore'); if (hidden.length === 1) setReview(false) }}>Show</button>
        </div>
      })}
    </> : <>
      {notice && recent && <div className="tp-restore tp-feedback" role="status">
        {!temporary && stateFor(recent) === 'suggest' && notice.type !== 'routine-collection'
          ? <><span>Hidden again. Keep it hidden?</span><button type="button" onClick={() => { choose(recent, 'keep'); setReview(true) }}>Keep hidden</button></>
          : <span>{temporary ? 'Hidden for this view' : 'Hidden for today'}</span>}
        <button type="button" onClick={() => choose(recent, 'restore')}>Undo</button>
      </div>}
      {!dayRows.length && <p className="tp-quiet">{lateRows.length && !page.loading ? 'Nothing else for today.' : page.loading ? 'Loading your list…' : hidden.length || narrowed(filter) ? 'No other items to show.' : done.length ? 'Nothing left to do.' : 'Nothing on the list.'}</p>}
      <TodoList {...shared} items={dayRows} canMove={i => !i.completed && !times.has(i.id) && !!page.canMoveTodo?.(i)} onMove={page.onMoveTodo}
        onHide={hide}
        extraAction={i => i === pendingFold
          ? undo(i)
          : clashes.has(i.id) && !clashes.get(i.id)!.same && onSkipRoutine && <button type="button" className="tp-stop-skip" onClick={() => onSkipRoutine(i)} aria-label={'Skip ' + displayTitle(i.title) + ' this time'}>Skip this time</button>} />
      {!!lateRows.length && <section className="tp-late-work" aria-labelledby="tp-late">
        <h3 id="tp-late">Late <span className="tp-number">{lateRows.filter(i => i !== pendingFold).length}</span></h3>
        <TodoList {...shared} items={lateRows.slice(0, LATE_SHOWN)} onHide={hide} extraAction={i => i === pendingFold && undo(i)} />
        {lateRows.length > LATE_SHOWN && <details className="tp-finished"><summary>{lateRows.length - LATE_SHOWN} more late</summary>
          <TodoList {...shared} items={lateRows.slice(LATE_SHOWN)} onHide={hide} extraAction={i => i === pendingFold && undo(i)} /></details>}
      </section>}
      {!!done.length && <details className="tp-finished"><summary>{done.length} finished</summary><TodoList {...shared} items={done} /></details>}
      {!!skipped.length && <details className="tp-finished"><summary>{skipped.length} skipped</summary>
        {skipped.map(item => <button key={item.id} type="button" className="tp-skipped" onClick={() => onSelect(item.id)}>{displayTitle(item.title)} · {ownerLabel(item)}</button>)}
      </details>}
    </>}
  </section>
}
