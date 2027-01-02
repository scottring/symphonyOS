// Gathers what the magic timeline draws from: the saved day, what the family
// still does, what it has learned, and what was prepared. The rules are in
// lib/today; this only holds what they brought back in this browser.

import { createElement, useCallback, useMemo, useState } from 'react'
import type { FamilyMember } from '@/types/family'
import type { Task } from '@/types/task'
import type { TimelineItem } from '@/types/timeline'
import type { ChangeOp } from '@/lib/canvas/changeCard'
import type { DayPrep } from '@/lib/today/dayPrep'
import { prepLines } from '@/lib/today/prepLines'
import { LANTERNS, aboutWho, noteFor, noteOf, ribbonPeople, sortDay, type AwayRow, type Lantern } from '@/lib/today/magicDay'
import { inUse, weekdayHabits, type Habit, type RoutineUse } from '@/lib/today/learned'
import { isHidden, type Hidden } from '@/lib/today/timelineHidden'
import { saidOf, type PairKind } from '@/lib/today/sameThing'
import { readKept, saveKept, type MagicKept } from '@/lib/today/magicKept'
import type { LiveDay, Pair } from '@/lib/today/liveDay'
import type { LiveKidDay } from '@/lib/today/liveKids'
import { routineIdOfRow } from '@/components/schedule/todayPreview'
import { localYmd } from '@/lib/cadence/config'
import { DayPrepCard, type PrepActions } from './DayPrepCard'
import type { MagicDayProps } from './MagicDay'

export interface MagicInput {
  userId?: string | null
  members: readonly FamilyMember[]
  meId?: string | null
  use: RoutineUse
  /** Open and finished: what was done on past Saturdays. */
  tasks: readonly Task[]
  allDay?: readonly string[]
  prep?: { day: DayPrep; actions?: PrepActions; again?: () => void; working?: boolean } | null
  /** Keep a routine on the timeline for good, for everyone. */
  onShowRoutine?: (routineId: string) => void
  /** What they hid from their own timeline, and how to hide or bring back. */
  hidden?: readonly Hidden[]
  onHide?: (items: readonly TimelineItem[], title: string, hide: boolean) => void
  /** Two that look alike: keep both, or show one. Remembered for next time. */
  onPair?: (kind: PairKind, pair: Pair) => void
  onAdd?: (title: string, at: { day: Date; time?: string }) => Promise<boolean>
}

const NO_HIDDEN: readonly Hidden[] = []
const NO_TASKS: readonly Task[] = [], NO_MEMBERS: readonly FamilyMember[] = []
const touches = (i: TimelineItem, ops: readonly ChangeOp[]) => {
  const id = i.id.replace(/^task-/, ''), routine = routineIdOfRow(i.id)
  return ops.some((o) => (i.type === 'task' ? o.taskId === id || o.fromTaskId === id : i.type === 'event' ? `event-${o.eventId}` === i.id : !!routine && o.routineId === routine))
}

export function useMagicDay({ viewedDate, isToday, items, todo, ops, magic, kids, whoOf }: {
  viewedDate: Date; isToday: boolean; items: readonly TimelineItem[]; todo: readonly TimelineItem[]
  ops: readonly ChangeOp[]; magic?: MagicInput; kids: readonly LiveKidDay[]; whoOf?: (item: TimelineItem) => readonly string[]
}) {
  const user = magic?.userId ?? 'me', ymd = localYmd(viewedDate), tasks = magic?.tasks ?? NO_TASKS
  const [kept, setKept] = useState<MagicKept>(() => readKept(user))
  const keep = useCallback((next: MagicKept) => { setKept(next); saveKept(user, next) }, [user])
  // Nobody told the page what the family does: everything shows.
  const use = magic ? magic.use : 'unknown'

  const members = magic?.members ?? NO_MEMBERS, meId = magic?.meId
  const people = useMemo(() => {
    const family = ribbonPeople(members, meId)
    if (family.length) return family
    // A page with no family list (samples, the first paint): you, and the kids with a day.
    const ink = [['#79baff', '#357dc9'], ['#ffa473', '#d96a30'], ['#62dccc', '#0b8979'], ['#c6a0ff', '#9062bd']]
    return [{ id: meId ?? 'me', name: 'You' }, ...kids].map((p, i) => ({ id: p.id, name: p.name, initial: p.name[0], kid: i > 0, night: ink[i % 4][0], day: ink[i % 4][1] }))
  }, [members, meId, kids])

  // The people picked by name: what hangs at the top is for or about them.
  const [only, setOnly] = useState<readonly string[]>([])
  const mine = meId ?? people.find((x) => !x.kid)?.id
  const theirs = useCallback((title: string, item?: TimelineItem) => !only.length || aboutWho({ title, itemId: item?.id }, (item && whoOf?.(item)) ?? [], people, mine).some((id) => only.includes(id)), [only, whoOf, people, mine])

  const hidden = magic?.hidden ?? NO_HIDDEN
  const said = useCallback((routineId: string, title: string) => saidOf(hidden, routineId, title), [hidden])
  const sorted = useMemo(() => sortDay({
    hid: (i) => isHidden(i, ymd, hidden), theirs: (i) => theirs(i.title, i),
    items, todo, use, day: viewedDate, isToday, now: new Date(), touched: (i) => touches(i, ops),
    kept: { routine: (id) => kept.routines.includes(id), task: (id) => !!kept.tasks[ymd]?.includes(id) },
  }), [items, todo, use, viewedDate, isToday, ops, kept, ymd, hidden, theirs])

  const habits = useMemo(() => weekdayHabits({
    // Only what this person did: a habit of someone else's is theirs.
    tasks: tasks.filter((t) => !t.completed || !t.assignedTo || t.assignedTo === meId), day: viewedDate, quiet: new Set(kept.quiet),
    onDay: [...items, ...todo].map((i) => i.title),
  }), [tasks, meId, viewedDate, items, todo, kept.quiet])

  const all = useMemo(() => new Map([...todo, ...items].map((i) => [i.id, i])), [todo, items])
  const lines = magic?.prep ? prepLines(magic.prep.day) : []

  const lanternsOf = (day: LiveDay): Lantern[] => {
    const order = new Map(sorted.lanterns.map((i, n) => [i.id, n]))
    const own = [...day.loose].sort((a, b) => (order.get(a.itemId ?? '') ?? -1) - (order.get(b.itemId ?? '') ?? -1)).map((l): Lantern => {
      const item = l.itemId ? all.get(l.itemId) : undefined
      return { ...l, secret: item?.context === 'work' || item?.context === 'personal', ...(item && isToday ? { note: noteOf(item, viewedDate) } : {}) }
    })
    // One idea at a time, and only a fourth lantern at most.
    const idea = own.length <= LANTERNS ? habits.find((h) => !h.time && theirs(h.title)) : undefined
    return idea ? [...own, { key: `habit-${idea.key}`, title: idea.title, done: false, secret: false, learned: idea }] : own
  }

  /** Prepared lines beside the thing each is about; the rest are for the day. */
  const notes = (day: LiveDay) => {
    const things = [...day.rows.flatMap((r) => (r.kind === 'card' ? [{ key: r.key, title: r.title }] : [])), ...day.loose]
    const by = new Map<string, string[]>()
    const rest: string[] = []
    for (const l of lines) { const t = noteFor(l, things); if (t) by.set(t.key, [...(by.get(t.key) ?? []), l]); else rest.push(l) }
    return { by, rest }
  }

  const page = (day: LiveDay): Pick<MagicDayProps, 'people' | 'meId' | 'only' | 'onOnly' | 'lanterns' | 'away' | 'habits' | 'prepared'> => {
    const p = magic?.prep
    return {
      people, meId: mine, only, onOnly: setOnly, lanterns: lanternsOf(day), away: sorted.away, habits,
      ...(p ? { prepared: { count: notes(day).rest.length, card: createElement(DayPrepCard, { prep: p.day, open: true, actions: p.actions, again: p.again, working: p.working }) } } : {}),
    }
  }

  const sheet = (day: LiveDay, on: Pick<MagicDayProps['sheet'], 'actionsFor' | 'onSelect' | 'onToggleDone'>): MagicDayProps['sheet'] => {
    const { by } = notes(day)
    return {
      ...on, away: sorted.away, itemOf: (id) => (id ? all.get(id) : undefined), notesFor: (key) => by.get(key) ?? [],
      onPair: magic?.onPair,
      onHide: magic?.onHide && ((items, title) => magic.onHide!(items, title, true)),
      onBringBack: (row: AwayRow) => {
        const item = all.get(row.id)
        if (row.kind === 'hidden') { 
          if (!item) return
          magic?.onHide?.([item], item.title, false)
          // Hidden, and nobody has done it lately either: back means shown.
          if (item.originalRoutine && !inUse(item, use, new Date(), (id) => kept.routines.includes(id))) magic?.onShowRoutine?.(item.originalRoutine.id)
          return
        }
        const routine = row.kind === 'routine' ? item?.originalRoutine?.id : undefined
        if (routine && magic?.onShowRoutine) { magic.onShowRoutine(routine); return }
        keep(routine ? { ...kept, routines: [...new Set([...kept.routines, routine])] } : { ...kept, tasks: { ...kept.tasks, [ymd]: [...new Set([...(kept.tasks[ymd] ?? []), row.id])] } })
      },
      onHabit: async (h: Habit, what) => {
        if (what === 'stop') { keep({ ...kept, quiet: [...kept.quiet, h.key] }); return true }
        return (await magic?.onAdd?.(h.title, { day: viewedDate, time: h.time })) ?? false
      },
    }
  }
  return { items: sorted.items, todo: sorted.todo, said, page, sheet }
}
