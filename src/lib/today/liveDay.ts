// src/lib/today/liveDay.ts
//
// The day as pictures, redrawn while the person talks (Scott, 2026-12-31:
// "morphing in front of my eyes as we have the conversation"). The day's own
// things with the pending draft already applied, so the page shows the day as
// it WOULD be. Pure: nothing here writes, and nothing is saved until Save.

import type { TimelineItem } from '@/types/timeline'
import type { ChangeOp, ChangeSet } from '@/lib/canvas/changeCard'
import { opRow } from '@/lib/canvas/changeCard'
import { overlapsOf } from '@/components/schedule/TodayAgenda'
import { routineIdOfRow } from '@/components/schedule/todayPreview'
import { sameThing, type PairKind } from './sameThing'
import { localYmd } from '@/lib/cadence/config'
import { formatTimeLong } from '@/lib/timeUtils'
import { agendaEntries, type AgendaEntry } from './agenda'
import { routineClashes } from './routineClash'
import { displayTitle } from './displayTitle'
import { roomFor } from './roomPicture'
import { kidCards, kidNotes, type LiveKidDay, type LiveKidNote } from './liveKids'

export type LiveTone = 'changed' | 'clash'

export interface LiveCard {
  kind: 'card'
  /** The thing itself, so a card keeps its place while the draft changes. */
  key: string
  /** Opens its details; absent for something that only exists in the draft. */
  itemId?: string
  /** Family member IDs already on the visible activity. */
  people?: readonly string[]
  title: string
  detail: string
  start: Date
  end: Date
  hasEnd: boolean
  /** A room on the town map, for the picture. */
  room: string
  /** An ordinary routine: one quiet line, no picture. */
  small: boolean
  done: boolean
  /** The pending draft changes it, so the draft decides until it is saved. */
  drafted: boolean
  tone?: LiveTone
  tag?: string
  /** A kid's part of the day, not the person's own. */
  kid?: string
  /** The routine this is today's version of: one card for both. */
  standsFor?: Pair
  /** Overlaps a routine, and may be the same thing by a name we can't tell. */
  maybe?: Pair
}
/** A routine, and the thing that stands for it. */
export interface Pair { routineId: string; itemId: string; routine: string; title: string }
export interface LiveOpen { kind: 'open'; key: string; start: Date; end: Date }
export interface LiveLoose { key: string; itemId?: string; title: string; done: boolean; tag?: string }

export interface LiveDay {
  rows: (LiveCard | LiveOpen)[]
  /** On this day with no time yet. */
  loose: LiveLoose[]
  /** Changes in the draft that this day's picture cannot show. */
  also: { key: string; title: string; where: string }[]
  /** What the draft says for a kid besides the cards, in full. */
  kids: LiveKidNote[]
}

const MIN_OPEN_MS = 60 * 60_000
const DEFAULT_MS = 30 * 60_000

const at = (ymd: string, hhmm: string) => {
  const [y, m, d] = ymd.split('-').map(Number)
  const [h, min] = hhmm.split(':').map(Number)
  return new Date(y, m - 1, d, h, min)
}
const isRoutine = (i: TimelineItem) => i.type === 'routine' || i.type === 'routine-collection'
/** The same new thing across drafts: each draft renumbers its rows. */
export const addKey = (title: string) => `add-${title.trim().toLowerCase()}`

/** The op that changes this row, if the draft has one. */
function opFor(item: TimelineItem, ops: readonly ChangeOp[], ymd: string): ChangeOp | undefined {
  if (item.type === 'task') {
    const id = item.id.replace(/^task-/, '')
    return ops.find((o) => o.taskId === id || o.fromTaskId === id)
  }
  if (item.type === 'event') return ops.find((o) => (o.op === 'event_move' || o.op === 'event_cancel') && `event-${o.eventId}` === item.id)
  const id = routineIdOfRow(item.id)
  return id ? ops.find((o) => o.routineId === id && o.op.startsWith('routine_') && o.date === ymd) : undefined
}

/** Where an op puts its thing: this day (with or without a time), or off it. */
function landing(op: ChangeOp, ymd: string): { on: boolean; time?: string } | null {
  switch (op.op) {
    case 'add': if (op.endsOn && op.date) return { on: op.date <= ymd && ymd <= op.endsOn }
      return { on: op.date === ymd, ...(op.time ? { time: op.time } : {}) }
    case 'place': case 'event_move': return { on: op.date === ymd, ...(op.time ? { time: op.time } : {}) }
    case 'routine_move': return { on: op.toDate === ymd, ...(op.time ? { time: op.time } : {}) }
    case 'unplace': case 'someday': case 'talk': case 'routine_skip': case 'event_cancel': return { on: false }
    default: return null
  }
}

export interface LiveDayInput {
  day: Date
  /** The day's timed things as saved, background routines left out. */
  items: readonly TimelineItem[]
  /** On the day with no time, as saved. */
  todo: readonly TimelineItem[]
  set: ChangeSet | null
  whoOf?: (item: TimelineItem) => readonly string[]
  /** Where new things stood in the draft before this one (addTimes). */
  before?: ReadonlyMap<string, string>
  /** The kids' days as saved. */
  kids?: readonly LiveKidDay[]
  today?: string
  /** Talking through several days: a thing moved here, as it stands on its own day. */
  elsewhere?: (op: ChangeOp) => { item: TimelineItem; from: Date } | undefined
  /** What they said about a routine and a thing that looks like it. */
  said?: (routineId: string, title: string) => PairKind | undefined
}

export function buildLiveDay({ day, items, todo, set, whoOf, before, kids = [], today, elsewhere, said }: LiveDayInput): LiveDay {
  const ymd = localYmd(day)
  const ops = set?.ops ?? []
  const shown = new Set<string>()
  let timed: { item: TimelineItem; key: string; tag?: string }[] = []
  const loose: LiveLoose[] = []

  // A new thing in the draft says itself who it is for.
  const draftWho = new Map<string, readonly string[]>()
  const peopleOf = whoOf && ((item: TimelineItem) => draftWho.get(item.id) ?? whoOf(item))

  const put = (item: TimelineItem, key: string, start: Date | null, end: Date | null, tag?: string, itemId?: string) => {
    if (start) timed.push({ item: { ...item, startTime: start, endTime: end, allDay: false, isSubtask: false }, key, ...(tag ? { tag } : {}) })
    else loose.push({ key, ...(itemId ? { itemId } : {}), title: displayTitle(item.title), done: item.completed, ...(tag ? { tag } : {}) })
  }

  // What is on the day now, with the draft's change to it applied.
  const saved = [
    ...agendaEntries(items).map((e) => ({ item: e.item, entry: e as AgendaEntry | null })),
    ...todo.filter((i) => i.type !== 'event').map((item) => ({ item, entry: null })),
  ]
  const seen = new Set<string>()
  for (const { item, entry } of saved) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    const op = opFor(item, ops, ymd)
    const to = op && !op.question ? landing(op, ymd) : null
    if (op && to && !to.on) {
      // Gone from the day; "also" says where it went.
      if (op.op === 'routine_skip') continue
      continue
    }
    if (op && to) {
      shown.add(op.key)
      const start = to.time ? at(ymd, to.time) : null
      const length = op.minutes ? op.minutes * 60_000 : entry?.hasEnd ? entry.end.getTime() - entry.start.getTime() : 0
      const moved = entry && start && entry.start.getTime() !== start.getTime()
      const tag = moved ? `Moved from ${formatTimeLong(entry.start)}` : !entry && start ? 'Now has a time' : op.minutes ? 'New length' : 'Changed'
      put(item, item.id, start, start && length ? new Date(start.getTime() + length) : null, tag, item.id)
      continue
    }
    let tag: string | undefined
    let row = item
    if (op && !op.question) {
      if (op.op === 'done') { row = { ...item, completed: true }; tag = 'Done'; shown.add(op.key) }
      else if (op.op === 'merge') {
        if (item.id === `task-${op.fromTaskId}`) { shown.add(op.key); continue }
        tag = 'Two joined into one'; shown.add(op.key)
      } else if (op.op === 'assign' || op.op === 'routine_who') { tag = op.assigneeName ? `Now ${op.assigneeName.split(' ')[0]}` : 'Changed'; shown.add(op.key) }
    }
    put(row, item.id, entry?.start ?? null, entry?.hasEnd ? entry.end : null, tag, item.id)
  }

  // What the draft brings onto the day.
  for (const op of ops) {
    if (shown.has(op.key) || op.question) continue
    const to = landing(op, ymd)
    if (!to?.on) continue
    shown.add(op.key)
    const start = to.time ? at(ymd, to.time) : null
    const isNew = op.op === 'add'
    const key = op.taskId ? `task-${op.taskId}` : op.routineId ? `routine-${op.routineId}` : op.eventId ? `event-${op.eventId}` : addKey(op.title)
    const was = isNew ? before?.get(`${key}|${ymd}`) : undefined
    const who = isNew ? op.assignees ?? (op.assignee ? [op.assignee] : undefined) : undefined
    if (who?.length) draftWho.set(key, who)
    const from = isNew ? undefined : elsewhere?.(op)
    const tag = isNew
      ? was && op.time && was !== op.time ? `Moved from ${formatTimeLong(at(ymd, was))}` : 'New'
      : from ? `Moved from ${from.from.toLocaleDateString('en-US', { weekday: 'long' })}` : 'Moved to this day'
    const type = op.routineId ? 'routine' : op.eventId ? 'event' : 'task'
    const old = from?.item
    const length = op.minutes ? op.minutes * 60_000 : old?.startTime && old.endTime ? old.endTime.getTime() - old.startTime.getTime() : 0
    // A daily routine moved here stands beside this day's own one.
    const place = seen.has(old?.id ?? key) ? `${key}-moved` : key
    put(old ? { ...old, id: place === key ? old.id : place } : { id: key, type, title: op.title, startTime: start, endTime: null, completed: false, context: op.context } as TimelineItem,
      place, start, start && length > 0 ? new Date(start.getTime() + length) : null, tag, isNew ? undefined : old?.id ?? key)
  }

  // That day's version of a routine stands for it. A routine the draft itself
  // changes is left as they said.
  const pair = (r: TimelineItem, title: string): Pair => ({ routineId: routineIdOfRow(r.id)!, itemId: r.id, routine: displayTitle(r.title), title })
  const everyone = (i: TimelineItem) => /\bfamily\b/i.test(i.title)
  const together = (a: TimelineItem, b: TimelineItem) => {
    if (everyone(a) || everyone(b)) return true
    const x = peopleOf?.(a) ?? [], y = peopleOf?.(b) ?? []
    return !x.length || !y.length || x.some((id) => y.includes(id))
  }
  const standsFor = new Map<string, Pair>()
  for (const r of timed.filter((t) => routineIdOfRow(t.item.id) && !t.tag)) {
    const like = (o: (typeof timed)[number]) => {
      if (routineIdOfRow(o.item.id) || standsFor.has(o.key)) return false
      const told = said?.(routineIdOfRow(r.item.id)!, displayTitle(o.item.title))
      if (told) return told === 'same' && Math.abs(o.item.startTime!.getTime() - r.item.startTime!.getTime()) <= 180 * 60_000
      return together(r.item, o.item) && sameThing({ title: r.item.title, start: r.item.startTime! }, { title: o.item.title, start: o.item.startTime! })
    }
    const found = timed.filter(like).sort((a, b) => Math.abs(a.item.startTime!.getTime() - r.item.startTime!.getTime()) - Math.abs(b.item.startTime!.getTime() - r.item.startTime!.getTime()))[0]
    if (found) standsFor.set(found.key, pair(r.item, displayTitle(found.item.title)))
  }
  const stoodFor = new Set([...standsFor.values()].map((p) => p.itemId))
  timed = timed.filter((t) => !stoodFor.has(t.item.id))

  // Clashes are judged on the day as drafted, not as saved.
  const entries = agendaEntries(timed.map((t) => t.item))
  const overlaps = overlapsOf(entries)
  const clashes = peopleOf ? routineClashes(entries, peopleOf) : new Map<string, { with: string }>()
  const clashOf = (id: string) => overlaps.get(id)?.with ?? clashes.get(id)?.with
  // Both sides of an overlap say so, not only the later one.
  const titles = new Map(timed.map((t) => [t.item.id, displayTitle(t.item.title)]))
  const others = new Map([...overlaps, ...clashes].map(([id, c]) => [c.with, titles.get(id)!]))

  const cards: LiveCard[] = timed.map(({ item, key, tag }) => {
    const start = item.startTime!
    const hasEnd = !!item.endTime && item.endTime > start
    const end = hasEnd ? item.endTime! : new Date(start.getTime() + DEFAULT_MS)
    const title = displayTitle(item.title)
    const clash = item.completed || item.skipped ? undefined : clashOf(item.id) ?? others.get(title)
    const fromDraft = key.startsWith('add-')
    const near = clash ? timed.find((t) => t.item !== item && displayTitle(t.item.title) === clash) : undefined
    const mine = routineIdOfRow(item.id), theirs = near && routineIdOfRow(near.item.id)
    const maybe = near && !tag?.startsWith('Moved') && !!mine !== !!theirs ? (mine ? pair(item, clash!) : pair(near.item, title)) : undefined
    return {
      kind: 'card', key, ...(fromDraft ? {} : { itemId: item.id }), title, start, end, hasEnd,
      people: peopleOf?.(item),
      detail: [hasEnd ? `Until ${formatTimeLong(end)}` : null, item.location?.split(/[\n,]/)[0].trim() || null].filter(Boolean).join(' · '),
      room: roomFor(item),
      small: isRoutine(item) && !tag && !clash,
      done: item.completed || !!item.skipped,
      drafted: !!tag,
      ...(standsFor.has(key) ? { standsFor: standsFor.get(key)! } : {}),
      ...(maybe ? { maybe } : {}),
      ...(tag ? { tone: 'changed' as const, tag } : {}),
      ...(clash ? { tone: 'clash' as const, tag: tag ? `${tag} · Overlaps ${clash}` : `Overlaps ${clash}` } : {}),
    }
  })

  // Open stretches between things that take real time. A quick routine
  // inside one does not break it up.
  const open: LiveOpen[] = []
  let last: LiveCard | null = null
  for (const c of cards.filter((x) => !x.small || x.hasEnd).sort((a, b) => a.start.getTime() - b.start.getTime())) {
    if (last && c.start.getTime() - last.end.getTime() >= MIN_OPEN_MS) open.push({ kind: 'open', key: `open-${last.key}`, start: last.end, end: c.start })
    if (!last || c.end > last.end) last = c
  }
  const rows = [...cards, ...kidCards(ops, ymd, kids, false), ...open].sort((a, b) => a.start.getTime() - b.start.getTime() || (a.kind === 'open' ? -1 : 1) - (b.kind === 'open' ? -1 : 1))

  const also = ops.filter((o) => !shown.has(o.key) && !o.kid).map((o) => {
    const r = opRow(o, day)
    return { key: o.key, title: r.title, where: o.question ?? (o.op === 'routine_skip' && o.date === ymd ? 'Skipped this day' : r.where.replace(/^→ /, '')) }
  })
  return { rows, loose, also, kids: kidNotes(ops, ymd, today ?? ymd) }
}

/** Where this draft's new things stand, for the next draft's "Moved from". */
export function addTimes(set: ChangeSet | null): Map<string, string> {
  return new Map((set?.ops ?? []).flatMap((o) => (o.op === 'add' && o.time ? [[`${addKey(o.title)}|${o.date}`, o.time] as const] : [])))
}
