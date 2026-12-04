import { useMemo } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import type { Task } from '@/types/task'
import type { FamilyMember } from '@/types/family'
import { useGoalsContext } from '@/contexts/GoalsContext'
import { useSupabaseTasks } from '@/hooks/useSupabaseTasks'
import { useDomain } from '@/hooks/useDomain'
import { useAssigneeFilter } from '@/hooks/useAssigneeFilter'
import { useFamilyMembers } from '@/hooks/useFamilyMembers'
import { useHouseholdSeasons } from '@/hooks/useHouseholdSeasons'
import { useSelectionOptional } from '@/shell/providers/SelectionProvider'
import { filterInboxTasksForLayers, filterTasksForLayers, matchesLayers } from '@/lib/today/domainFilter'
import { planPeopleLens } from '@/lib/planning/peopleLens'
import { periodBounds, selectPeriodTasks, isCurrentPeriod, isUndatedLegacyDone, type PeriodBounds } from '@/lib/planning/periodPage'
import { committedTo } from '@/lib/placement/model'
import { localYmd, parseLocalYmd, readCadenceConfig, weekStartAnchor } from '@/lib/cadence/config'
import { displayTitle } from '@/lib/today/displayTitle'
import { addDays } from '@/lib/dateUtils'
import { TaskCheckbox } from '@/components/schedule/TaskCheckbox'
import { planNodes, type PlanNode } from '@/components/plan/constellation/model'
import { parentsOf } from '@/components/plan/constellation/connections'
import { arcPath, pointAt } from './sunPath'
import { PictureSky, type PicturePageId } from './PictureSky'
import { Person } from './TodayPicture'

/**
 * Month, Season and Year as pictures (Scott, 2026-12-04: "overhaul the week,
 * month, quarter and year pages commensurate with the today page"). The same
 * sky as Today; across it, the period's parts as stops on one arc — the
 * month's weeks, the season's months, the year's seasons — the current one
 * lit, the ones gone faded, a now dot where today falls. On the paper below,
 * the period's goals as a plain list (each with what it is for above it),
 * the level above beside it for reading, and the parts below with theirs.
 * Lists above the week are for looking: tick a task done and tap to open;
 * every other change goes through Claude.
 */

const ROUTE_LEVEL: Record<string, 0 | 1 | 2> = { '/year': 0, '/season': 1, '/month': 2 }
const PAGE_OF: PicturePageId[] = ['year', 'season', 'month']

interface Stop { key: string; top: string; big: string; label: string; lit: boolean; past: boolean; anchor: string }

/** The parts of a period, in order, from the first that starts in it. */
function partsOf(level: 'month' | 'season', from: Date, until: Date, seasons: Parameters<typeof periodBounds>[2]): PeriodBounds[] {
  const out: PeriodBounds[] = []
  let b = periodBounds(level, from, seasons)
  if (b.start < from) b = periodBounds(level, b.next, seasons)
  while (b.start < until && out.length < 13) {
    out.push(b)
    b = periodBounds(level, b.next, seasons)
  }
  return out
}

const short = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-GB', o)

export function HorizonPicture() {
  const selection = useSelectionOptional()
  const navigate = useNavigate()
  const { goals } = useGoalsContext()
  const { tasks, toggleTask, loading } = useSupabaseTasks()
  const { layers } = useDomain()
  const [people] = useAssigneeFilter()
  const { getCurrentUserMember, members } = useFamilyMembers()
  const { seasons } = useHouseholdSeasons()
  const { pathname } = useLocation()
  const [params, setParams] = useSearchParams()

  const raw = params.get('start')
  const parsed = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? parseLocalYmd(raw) : new Date()
  const anchor = Number.isNaN(parsed.getTime()) ? new Date() : parsed
  const horizonParam = params.get('horizon')
  const requested = horizonParam !== null && /^[0-2]$/.test(horizonParam) ? Number(horizonParam) as 0 | 1 | 2 : null
  const level = requested ?? ROUTE_LEVEL[pathname] ?? 2
  const now = new Date()
  const weekStartsOn = readCadenceConfig().weekStartsOn
  const yearB = periodBounds('year', anchor, seasons), seasonB = periodBounds('season', anchor, seasons), monthB = periodBounds('month', anchor, seasons)
  const bounds = [yearB, seasonB, monthB][level]
  const current = isCurrentPeriod(bounds, now)
  // A season reads the year its own name carries (ConstellationPage's rule).
  const year = level === 1 ? seasonB.start.getFullYear() : anchor.getFullYear()

  const meId = getCurrentUserMember()?.id ?? null
  const lens = planPeopleLens(people, meId)
  const visible = useMemo(() => filterTasksForLayers(tasks, layers).filter(lens.keep), [tasks, layers, lens])
  const yearGoals = goals.filter((g) => g.year === year && g.status !== 'archived' && matchesLayers(g.context, layers) && lens.keep(g))
  const seasonTasks = (b: PeriodBounds) => selectPeriodTasks(visible, 'season', b.start, isCurrentPeriod(b, now), lens.scopeId, seasons)
  const monthTasks = (b: PeriodBounds) => selectPeriodTasks(visible, 'month', b.start, isCurrentPeriod(b, now), lens.scopeId, seasons)
  const thisWeek = weekStartAnchor(now, weekStartsOn)
  const weekTasks = (wk: Date) => visible.filter((t) => !isUndatedLegacyDone(t) && committedTo(t, 'week', wk, { isCurrent: localYmd(wk) === localYmd(thisWeek) }) !== undefined)
  const week = weekStartAnchor(isCurrentPeriod(monthB, now) ? now : monthB.start, weekStartsOn)
  const nodes = planNodes(yearGoals, [seasonTasks(seasonB), monthTasks(monthB), weekTasks(week)])
  const nodeOf = (level: number, id: string) => nodes.find((n) => n.level === level && n.id === id)
  const forOf = (level: number, id: string) => {
    const n = nodeOf(level, id)
    return n ? parentsOf(nodes, n).map((p) => displayTitle(p.title)) : []
  }
  const inboxCount = filterInboxTasksForLayers(tasks, layers).filter((t) => t.bucket === 'inbox' && !t.completed).length
  const memberById = new Map(members.map((m) => [m.id, m]))

  const setStart = (d: Date | null) => {
    const next = new URLSearchParams(params)
    if (d) next.set('start', localYmd(d)); else next.delete('start')
    next.delete('focus')
    setParams(next)
  }
  const openTask = (id: string) => selection?.setSelection({ kind: 'task', id })
  const goTo = (key: string) => document.getElementById(key)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })

  // ---- The parts drawn across the sky, and the lists on the paper --------
  const word = level === 0 ? String(year) : bounds.label.replace(/\s\d{4}$/, '')
  let stops: Stop[] = []
  let mainTitle = ''
  let mainRows: Task[] = []
  let mainLevel = 2
  let besideTitle = ''
  let beside: { id: string; title: string; done: boolean; goal?: boolean }[] = []
  let parts: { key: string; title: string; sub: string; rows: Task[]; rowLevel: number; lit: boolean; past: boolean }[] = []

  if (level === 2) {
    const weeks: Date[] = []
    for (let wk = weekStartAnchor(monthB.start, weekStartsOn); wk < monthB.end; wk = addDays(wk, 7)) weeks.push(wk)
    parts = weeks.map((wk) => {
      const end = addDays(wk, 6)
      return {
        key: `hp-${localYmd(wk)}`, title: `Week of ${short(wk, { day: 'numeric', month: 'short' })}`, sub: `${short(wk, { day: 'numeric', month: 'short' })} – ${short(end, { day: 'numeric', month: 'short' })}`,
        rows: weekTasks(wk), rowLevel: 3, lit: localYmd(wk) === localYmd(thisWeek), past: addDays(wk, 7) <= now,
      }
    })
    stops = parts.map((p, i) => ({ key: p.key, top: 'Week', big: String(weeks[i].getDate()), label: p.lit ? 'this week' : `${p.rows.filter((t) => !t.completed).length} to do`, lit: p.lit, past: p.past, anchor: p.key }))
    mainTitle = `${word}'s goals`
    mainRows = monthTasks(monthB)
    mainLevel = 2
    besideTitle = `${periodWordOf(seasonB)}, beside it`
    beside = seasonTasks(seasonB).map((t) => ({ id: t.id, title: t.title, done: t.completed }))
  } else if (level === 1) {
    const months = partsOf('month', seasonB.start, seasonB.end, seasons)
    parts = months.map((m) => ({
      key: `hp-${localYmd(m.start)}`, title: periodWordOf(m), sub: `${monthTasks(m).length} goals`,
      rows: monthTasks(m), rowLevel: 2, lit: isCurrentPeriod(m, now), past: m.end <= now,
    }))
    stops = parts.map((p, i) => ({ key: p.key, top: short(months[i].start, { year: 'numeric' }), big: short(months[i].start, { month: 'short' }), label: `${p.rows.length} ${p.rows.length === 1 ? 'goal' : 'goals'}`, lit: p.lit, past: p.past, anchor: p.key }))
    mainTitle = `${word}'s goals`
    mainRows = seasonTasks(seasonB)
    mainLevel = 1
    besideTitle = `${year}, beside it`
    beside = yearGoals.map((g) => ({ id: g.id, title: g.name, done: g.status === 'completed', goal: true }))
  } else {
    const yearSeasons = partsOf('season', new Date(year, 0, 1), new Date(year + 1, 0, 1), seasons)
    parts = yearSeasons.map((s) => ({
      key: `hp-${localYmd(s.start)}`, title: s.label, sub: `${short(s.start, { day: 'numeric', month: 'short' })} – ${short(addDays(s.end, -1), { day: 'numeric', month: 'short' })}`,
      rows: seasonTasks(s), rowLevel: 1, lit: isCurrentPeriod(s, now), past: s.end <= now,
    }))
    stops = parts.map((p, i) => ({ key: p.key, top: short(yearSeasons[i].start, { month: 'short' }), big: periodWordOf(yearSeasons[i]), label: p.lit ? `now · ${p.rows.length} ${p.rows.length === 1 ? 'goal' : 'goals'}` : `${p.rows.length} ${p.rows.length === 1 ? 'goal' : 'goals'}`, lit: p.lit, past: p.past, anchor: p.key }))
    mainTitle = `${year}'s goals`
  }

  const mainOpen = level === 0 ? yearGoals.filter((g) => g.status !== 'completed').length : mainRows.filter((t) => !t.completed).length
  const mainDone = level === 0 ? yearGoals.filter((g) => g.status === 'completed').length : mainRows.filter((t) => t.completed).length
  const mainCount = mainOpen + mainDone
  const sentence = mainCount === 0
    ? `Nothing written for ${word} yet. Tell Claude what ${word} is for.`
    : `${mainCount} ${mainCount === 1 ? 'goal' : 'goals'} for ${word}${mainDone ? `, ${mainDone} done` : ''}.${current ? ` ${daysLeft(bounds, now)}.` : ''}`
  const nowFraction = current ? (now.getTime() - bounds.start.getTime()) / (bounds.end.getTime() - bounds.start.getTime()) : null
  const levelName = ['year', 'season', 'month'][level]
  const span = level === 0 ? '' : `${short(bounds.start, { day: 'numeric', month: 'short' })} – ${short(addDays(bounds.end, -1), { day: 'numeric', month: 'short' })}`

  const taskRows = (rows: Task[], rowLevel: number, empty: string) => rows.length === 0
    ? <p className="tp-quiet">{loading ? 'Loading…' : empty}</p>
    : (
      <ul className="tp-todo">
        {rows.map((t) => {
          const title = displayTitle(t.title)
          const forWhat = forOf(rowLevel, t.id)
          const who = (t.assignedToAll?.length ? t.assignedToAll : t.assignedTo ? [t.assignedTo] : []).map((id) => memberById.get(id)).filter((m): m is FamilyMember => !!m)
          return (
            <li key={t.id} className={t.completed ? 'is-done' : ''}>
              <TaskCheckbox shape="circle" completed={t.completed} onToggleComplete={() => { void toggleTask(t.id) }} onToggleWaiting={() => {}}
                label={t.completed ? `Mark ${title} not done` : `Mark ${title} done`} />
              <button type="button" className="tp-todo-open" onClick={() => openTask(t.id)}>
                <span className="tp-todo-title">{title}</span>
                {(forWhat.length > 0 || who.length > 0) && (
                  <span className="tp-todo-sub hp-sub">
                    {forWhat.length > 0 && <span>For {forWhat.join(' · ')}</span>}
                    {who.map((m) => <Person key={m.id} member={m} />)}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    )

  return (
    <div className="tp-page hp-page" data-testid="horizon-picture">
      <PictureSky page={PAGE_OF[level]} label={bounds.label} inboxCount={inboxCount}
        eyebrow={<>{current ? `This ${levelName}` : levelName[0].toUpperCase() + levelName.slice(1)}{span && <> · {span}</>}</>}
        title={bounds.label}
        sentence={sentence}
        step={{
          prevLabel: `Previous ${levelName}`, nextLabel: `Next ${levelName}`,
          onPrev: () => setStart(bounds.prev), onNext: () => setStart(bounds.next),
          back: current ? undefined : { label: `This ${levelName}`, onBack: () => setStart(null) },
        }}>
        {stops.length > 0 && (
          <div className="tp-path wp-arc" aria-hidden="true">
            <svg viewBox="0 0 1000 300" preserveAspectRatio="none" className="tp-path-svg">
              <path d={arcPath(1000, 300)} className="tp-path-line" vectorEffect="non-scaling-stroke" />
            </svg>
            {nowFraction !== null && level !== 0 && (() => {
              const p = pointAt(Math.min(1, Math.max(0, nowFraction)))
              return <span className="tp-now" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}><span>now</span></span>
            })()}
            {stops.map((s, i) => {
              const p = pointAt((i + 0.5) / stops.length)
              return (
                <button key={s.key} type="button" tabIndex={-1} onClick={() => goTo(s.anchor)}
                  className={`wp-daynode hp-node${s.lit ? ' is-today' : ''}${s.past ? ' is-past' : ''}`}
                  style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>
                  <span className="wp-daydisc"><small>{s.top}</small><b>{s.big}</b></span>
                  <span className="tp-node-label">{s.label}</span>
                </button>
              )
            })}
          </div>
        )}
      </PictureSky>

      <div className="tp-sheet">
        <div className="hp-top">
          <section aria-labelledby="hp-main" className="hp-main">
            <h2 id="hp-main" className="tp-h2">{mainTitle}</h2>
            {level === 0
              ? (yearGoals.length === 0
                ? <p className="tp-quiet">{loading ? 'Loading…' : `Nothing written for ${year} yet.`}</p>
                : (
                  <ul className="tp-todo">
                    {yearGoals.map((g) => (
                      <li key={g.id} className={g.status === 'completed' ? 'is-done' : ''}>
                        <span className={`hp-goal-mark${g.status === 'completed' ? ' is-done' : ''}`} aria-hidden="true" />
                        <button type="button" className="tp-todo-open" onClick={() => navigate(`/goals/${g.id}`)}>
                          <span className="tp-todo-title">{displayTitle(g.name)}</span>
                          {g.status === 'completed' && <span className="tp-todo-sub">Done</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                ))
              : taskRows(mainRows, mainLevel, `Nothing written for ${word} yet.`)}
          </section>
          {level !== 0 && (
            <aside aria-labelledby="hp-beside" className="hp-beside">
              <h2 id="hp-beside" className="tp-h2">{besideTitle}</h2>
              {beside.length === 0
                ? <p className="tp-quiet">Nothing written there.</p>
                : (
                  <ul className="hp-beside-list">
                    {/* What's still open; the done ones as a count, for reading. */}
                    {beside.filter((b) => !b.done).map((b) => (
                      <li key={b.id} className={b.done ? 'is-done' : ''}>
                        <button type="button" onClick={() => (b.goal ? navigate(`/goals/${b.id}`) : openTask(b.id))}>{displayTitle(b.title)}</button>
                      </li>
                    ))}
                    {beside.some((b) => b.done) && <li className="hp-beside-done">and {beside.filter((b) => b.done).length} done</li>}
                  </ul>
                )}
            </aside>
          )}
        </div>

        <section aria-labelledby="hp-parts" className="hp-parts-wrap">
          <h2 id="hp-parts" className="tp-h2">{level === 2 ? 'The weeks' : level === 1 ? 'The months' : 'The seasons'}</h2>
          <ol className="hp-parts">
            {parts.map((p) => (
              <li key={p.key} id={p.key} className={`hp-part${p.lit ? ' is-now' : ''}${p.past ? ' is-past' : ''}`}>
                <div className="hp-part-head"><span className="hp-part-title">{p.title}</span><span className="hp-part-sub">{p.sub}</span></div>
                {taskRows(p.rows, p.rowLevel, 'Nothing for it yet.')}
              </li>
            ))}
          </ol>
        </section>

        <p className="tp-foot">To change anything, tell Claude.</p>
      </div>
    </div>
  )
}

function periodWordOf(b: { label: string }) { return b.label.replace(/\s\d{4}$/, '') }

function daysLeft(b: PeriodBounds, now: Date): string {
  const days = Math.max(0, Math.ceil((b.end.getTime() - now.getTime()) / 86_400_000))
  if (days === 0) return 'Its last day'
  if (days > 60) return `${Math.round(days / 7)} weeks left`
  return `${days} ${days === 1 ? 'day' : 'days'} left`
}

export type { PlanNode }
