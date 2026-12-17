// /later — one list of everything that isn't today or this week: what was
// just written down, what has a day further off, and what was set aside.
// Month, Season, Year and Someday used to be four places for this
// (2026-12-16: "get rid of the whole cascading goals thing"). Each row
// offers the same verbs as everywhere else, through the same handlers.
// Nothing here is counted or nagged. What was let go ("not ever") is kept
// but never listed.
import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { usePendingDelete } from '@/hooks/usePendingDelete'
import { UndoToast } from '@/components/undo/UndoToast'
import { LoadFailedNotice } from '@/components/common/LoadFailedNotice'
import { useSupabaseTasks } from '@/hooks/useSupabaseTasks'
import { useGatedTaskActions } from '@/hooks/useGatedTaskActions'
import { useDomain } from '@/hooks/useDomain'
import { useAssigneeFilter } from '@/hooks/useAssigneeFilter'
import { planPeopleLens } from '@/lib/planning/peopleLens'
import { filterTasksForLayers } from '@/lib/today/domainFilter'
import { readTodayLook } from '@/lib/today/todayLook'
import { laterSections } from '@/lib/town/later'
import { placeLabel } from '@/lib/town/places'
import { loadTown, useTown } from '@/hooks/useTown'
import { MastheadCard } from '@/components/layout/MastheadCard'
import { PAGE_COLUMN } from '@/components/layout/pageLayout'
import { PictureSky } from '@/components/today-picture/PictureSky'
import { useSelection } from '@/shell/providers/SelectionProvider'
import { TriageRow, applyTriageVerdict, type Verdict } from '@/components/schedule/TriageRow'
import type { Task } from '@/types/task'

const SHOWN = 40

export function LaterPage() {
  const { tasks, loading, error, refetch, toggleTask, updateTask, deleteTask, pushTask, updateTasksBulk } = useSupabaseTasks()
  const { layers, all: showAllDomains } = useDomain()
  const gated = useGatedTaskActions({ updateTask, pushTask, updateTasksBulk }, (id) => tasks.find((t) => t.id === id))
  const { setSelection } = useSelection()
  const [search, setSearch] = useState('')
  const [whole, setWhole] = useState(false)

  // Delete is one tap from the row, so it waits out an Undo window first.
  const pendingDelete = usePendingDelete((id) => { void deleteTask(id) })
  const pendingIds = pendingDelete.pendingIds
  const today = useMemo(() => new Date(), [])
  const [people] = useAssigneeFilter()
  useTown()
  useEffect(() => { void loadTown().catch(() => {}) }, [])
  const here = useMemo(() => { const lens = planPeopleLens(people, null); return tasks.filter((t) => !pendingIds.includes(t.id) && lens.keep(t)) }, [tasks, pendingIds, people])
  const { fresh, dated, rest } = useMemo(() => laterSections(filterTasksForLayers(here, layers), today, search), [here, layers, today, search])
  const total = fresh.length + dated.length + rest.length
  // Empty because of the domain filter, not because there's nothing.
  const hidden = useMemo(() => { const a = laterSections(here, today, search); return a.fresh.length + a.dated.length + a.rest.length }, [here, today, search])
  // A failed read leaves the list empty; that is not "Nothing for later."
  // (The hook's error is also set by failed writes, so only when nothing arrived.)
  const loadFailed = !loading && !!error && tasks.length === 0

  const onVerdict = (t: Task, v: Verdict) => {
    void applyTriageVerdict(t, v, {
      viewedDate: today,
      onUpdateTask: (id, u) => gated.updateTask(id, u),
      onPushTask: (id, target) => gated.pushTask(id, target),
      onDeleteTask: (id) => pendingDelete.schedule([id], 'Deleted'),
    })
  }

  const section = (title: string, rows: Task[], offer: Verdict[]) => rows.length === 0 ? null : (
    <section aria-label={title} className="mt-6">
      <h2 className="tp-h2">{title}</h2>
      <ul className="flex flex-col gap-1.5">
        {(whole || search ? rows : rows.slice(0, SHOWN)).map((t) => (
          <TriageRow key={t.id} task={t} lead="today" offer={offer} canDelete inline onOpen={() => setSelection({ kind: 'task', id: t.id })}
            meta={[t.scheduledFor?.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }), placeLabel(t.place)].filter(Boolean).join(', ') || undefined}
            onVerdict={onVerdict} onComplete={(task) => { void toggleTask(task.id) }} />
        ))}
      </ul>
      {!whole && !search && rows.length > SHOWN && (
        <button type="button" onClick={() => setWhole(true)} className="mt-2 text-[15px] font-medium text-primary-600 underline-offset-2 hover:underline">Show all {rows.length}</button>
      )}
    </section>
  )

  const list = (
    <>
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" aria-hidden="true" />
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find something" aria-label="Find something in Later"
          className="w-full rounded-xl border border-neutral-200 bg-bg-elevated py-2.5 pl-10 pr-3 text-[15px] text-neutral-800" />
      </label>
      {loading && total === 0 ? (
        <p className="py-6 text-[15px] text-neutral-500">Loading…</p>
      ) : loadFailed ? (
        <LoadFailedNotice variant="inline" className="py-6 text-[15px] text-neutral-500" title="Later didn’t load." onRetry={() => { void refetch() }} />
      ) : total === 0 && hidden > 0 ? (
        <p className="py-6 text-[15px] text-neutral-500">
          Nothing for later in the areas you're viewing.{' '}
          <button type="button" onClick={showAllDomains} className="font-medium text-primary-600 underline-offset-2 hover:underline">Show all domains</button>
        </p>
      ) : total === 0 ? (
        <p className="py-6 text-[15px] text-neutral-500">{search ? `Nothing here says “${search.trim()}”.` : 'Nothing for later.'}</p>
      ) : (
        <>
          {section('Not decided yet', fresh, ['today', 'tomorrow', 'week', 'someday', 'deleted'])}
          {section('On a date', dated, ['today', 'tomorrow', 'week', 'someday', 'deleted'])}
          {section('Later, no date', rest, ['today', 'tomorrow', 'week', 'deleted'])}
        </>
      )}
      <UndoToast action={pendingDelete.action} onUndo={pendingDelete.undo} onDismiss={pendingDelete.dismiss} />
    </>
  )

  if (readTodayLook() === 'picture') {
    return (
      <div className="tp-page" data-testid="later-page">
        <PictureSky page="later" label="Later" title="Later" sentence="Everything that isn’t today or this week." inboxCount={fresh.filter((t) => !t.bucket || t.bucket === 'inbox').length} />
        <div className="tp-sheet">{list}</div>
      </div>
    )
  }
  return (
    <div className="h-full overflow-auto" data-testid="later-page">
      <div className={PAGE_COLUMN}>
        <MastheadCard variant="page" title="Later" motif="history" subline="Everything that isn’t today or this week." />
        <div className="mt-4">{list}</div>
      </div>
    </div>
  )
}
