// What the magic timeline shows, and what it leaves out (Scott, 2027-01-02:
// "a clean look at your day, seemingly from scratch"). Everything with a time
// is a moment on the ribbons of whoever does it. At most three things without
// a time hang as lanterns. The rest is put away, one tap from coming back.
// PURE: nothing is deleted, moved or saved here.

import type { FamilyMember } from '@/types/family'
import type { TimelineItem } from '@/types/timeline'
import { memberShape } from '@/lib/wall/memberPageModel'
import { formatTimeLong } from '@/lib/timeUtils'
import { lateSince } from './late'
import { namedOn } from './prepLines'
import { shortTitle } from './shortTitle'
import { inUse, isRoutineItem, type Habit, type RoutineUse } from './learned'
import type { LiveCard } from './liveDay'
import type { Placed } from './magicTimeline'

export interface Person { id: string; name: string; initial: string; kid: boolean; /** On the dark skies, and by daylight. */ night: string; day: string }

const INKS: Record<string, readonly [string, string]> = {
  purple: ['#c6a0ff', '#9062bd'], blue: ['#79baff', '#357dc9'], orange: ['#ffa473', '#d96a30'],
  teal: ['#62dccc', '#0b8979'], green: ['#9be08a', '#3f8a3a'], pink: ['#ff9ccb', '#c2477f'],
}

/** The family in the order their ribbons run: the other grown-up, you, the kids. */
export function ribbonPeople(members: readonly FamilyMember[], meId: string | null | undefined): Person[] {
  const rank = (m: FamilyMember) => (memberShape(m) === 'kid' ? 2 : m.id === meId ? 1 : 0)
  const free = new Set(Object.keys(INKS))
  return members.filter((m) => m.member_type !== 'guest').sort((a, b) => rank(a) - rank(b) || a.display_order - b.display_order).map((m) => {
    const ink = free.has(m.color) ? m.color : [...free][0] ?? 'blue'
    free.delete(ink)
    const name = m.name.split(' ')[0]
    return { id: m.id, name, initial: name[0]?.toUpperCase() ?? '?', kid: memberShape(m) === 'kid', night: INKS[ink][0], day: INKS[ink][1] }
  })
}

export interface Moment {
  key: string
  card: LiveCard
  title: string
  start: Date
  end: Date
  /** Indexes into the people, in ribbon order. */
  who: number[]
  parts: Placed['parts']
  screen?: Placed['screen']
  /** An everyday thing: a smaller card. */
  small: boolean
  /** What one card stands for, when it stands for several. */
  steps?: { title: string; itemId?: string; start: Date; done: boolean }[]
  /** The steps are people, each with their own check. */
  twins?: boolean
  /** Symphony's idea, not theirs. */
  learned?: Habit
}

const BED = /\b(bed|bedtime|lights out|pajamas|sleep|upstairs)\b/i
const FAMILY = /\bfamily\b/i
const NEAR = 60 * 60_000

/** A part of a child's day runs until their next one. Free time isn't a thing
 *  they are busy with, so it doesn't fill the hours on its own. */
const lasts = (p: Placed) => (p.lane > 0 && !p.screen ? new Date(Math.min(p.card.end.getTime(), p.card.start.getTime() + 60 * 60_000)) : p.card.end)

const namedIn = (words: string, people: readonly Person[]) => people.filter((p) => new RegExp(`(^|[^\\p{L}])${p.name.replace(/[^\p{L}\p{N} ]/gu, '')}($|[^\\p{L}])`, 'iu').test(words)).map((p) => p.id)

/** The children a to-do is done with: "Skating with Ava", "Take the kids to the park". */
function kidsAlong(title: string, people: readonly Person[]): string[] {
  const along = title.match(/\b(?:with|take|bring)\b(.*)$/i)?.[1]
  if (!along) return []
  const kids = people.filter((p) => p.kid)
  return /^\s+(?:the|both|both the|my|our)\s+(?:kids|twins|children)\b/i.test(along) ? kids.map((p) => p.id) : namedIn(along, kids)
}

/** Whose a thing is when nobody was put on it. Something of the family's is
 *  everyone's. A calendar event says so in its name: "Ava's recital" is hers,
 *  "Lunch with Ava" is yours and hers. A to-do is yours, and a child's too
 *  when you do it with them: "Skating with Ava", "Take the kids to the park". */
export function whoIsIn(card: Pick<LiveCard, 'title' | 'itemId'>, people: readonly Person[], meId: string | null | undefined): string[] {
  const me = meId ? [meId] : []
  if (FAMILY.test(card.title)) return people.map((p) => p.id)
  const at = card.title.search(/\bwith\b/i), head = at < 0 ? card.title : card.title.slice(0, at)
  const said = (words: string) => namedIn(words, people)
  if (!card.itemId?.startsWith('event-')) return [...me, ...kidsAlong(card.title, people)]
  const theirs = said(head)
  return theirs.length ? [...theirs, ...(at < 0 ? [] : said(card.title.slice(at)))] : [...me, ...said(card.title)]
}

/** Who is on a thing: the people put on it. With nobody there, or only the
 *  one whose list it is on, its name says who else. */
export function whoFor(card: Pick<LiveCard, 'title' | 'itemId'>, named: readonly string[], people: readonly Person[], meId: string | null | undefined): string[] {
  // The page puts what has nobody on it under your name (TodayView's whoOf).
  if (!named.length || (named.length === 1 && named[0] === meId)) return whoIsIn(card, people, meId)
  return named.length === 1 && !card.itemId?.startsWith('event-') ? [...new Set([...named, ...kidsAlong(card.title, people)])] : [...named]
}

/** Everyone a thing is for or about: put on it, or named in it. "Settle the
 *  pickup with Dana" is Dana's too, "Book the kids' checkups" the children's. */
export function aboutWho(card: Pick<LiveCard, 'title' | 'itemId'>, named: readonly string[], people: readonly Person[], meId: string | null | undefined): string[] {
  const kids = /\b(?:kids|twins|children)\b/i.test(card.title) ? people.filter((p) => p.kid).map((p) => p.id) : []
  return [...new Set([...whoFor(card, named, people, meId), ...namedIn(card.title, people), ...kids, ...(FAMILY.test(card.title) ? people.map((p) => p.id) : [])])]
}

/** The same everyday thing at the same time for two people is one moment they
 *  share, with a check for each. */
function pairUp(all: readonly Moment[], people: readonly Person[]): Moment[] {
  const out: Moment[] = []
  for (const m of all) {
    const i = out.findIndex((x) => x.start.getTime() === m.start.getTime() && x.title.toLowerCase() === m.title.toLowerCase() && !x.card.tone && !m.card.tone && !x.parts.length && !m.parts.length && x.card.small && m.card.small)
    if (i < 0) { out.push(m); continue }
    const step = (x: Moment) => ({ title: x.who.map((w) => people[w]?.name).join(' and '), itemId: x.card.itemId, start: x.start, done: x.card.done })
    const was = out[i], steps = [...(was.steps ?? [step(was)]), step(m)]
    out[i] = { ...was, steps, twins: true, who: [...new Set([...was.who, ...m.who])].sort((a, b) => a - b), card: { ...was.card, done: steps.every((s) => s.done) } }
  }
  return out
}

/** The cards as moments. The steps of one bedtime are one moment. */
export function toMoments(placed: readonly Placed[], people: readonly Person[], meId: string | null | undefined): Moment[] {
  const at = new Map(people.map((p, i) => [p.id, i]))
  const all = placed.map((p): Moment => {
    const own = p.card.kid && p.lane > 0 ? [] : whoFor(p.card, p.card.people ?? [], people, meId)
    const ids = [...own, ...p.parts.map((x) => x.kidId)]
    const who = [...new Set(ids.flatMap((id) => at.get(id) ?? []))].sort((a, b) => a - b)
    return {
      key: p.card.key, card: p.card, title: shortTitle(p.card.title), start: p.card.start, end: lasts(p), parts: p.parts, ...(p.screen ? { screen: p.screen } : {}),
      who: who.length ? who : [at.get(meId ?? '') ?? 0], small: p.card.small || (p.lane > 0 && !p.card.tone),
    }
  }).sort((a, b) => a.start.getTime() - b.start.getTime())
  const out: Moment[] = []
  let bed: Moment | null = null
  for (const m of pairUp(all, people)) {
    const evening = m.start.getHours() >= 18 && m.card.small && !m.parts.length
    const last: Moment | undefined = bed?.steps ? { ...bed, start: bed.steps.at(-1)!.start } : bed ?? undefined
    if (evening && last && m.start.getTime() - last.start.getTime() <= NEAR && (bed!.steps || BED.test(bed!.title) || (BED.test(m.title) && m.start.getTime() - last.start.getTime() <= NEAR / 2))) {
      const step = (x: Moment) => ({ title: x.title, itemId: x.card.itemId, start: x.start, done: x.card.done })
      const steps = [...(bed!.steps ?? [step(bed!)]), step(m)]
      const who = [...new Set([...bed!.who, ...m.who])].sort((a, b) => a - b)
      const joined: Moment = {
        ...bed!, steps, who, end: new Date(Math.max(bed!.end.getTime(), m.end.getTime())), title: who.every((i) => people[i]?.kid) ? 'Kids to bed' : 'Bedtime',
        card: { ...bed!.card, done: steps.every((s) => s.done), detail: '' },
      }
      out[out.indexOf(bed!)] = joined
      bed = joined
      continue
    }
    // One list of bedtime steps is the same moment by another name.
    const own = evening && /\bbedtime\b/i.test(m.title) && m.who.every((i) => people[i]?.kid) ? { ...m, title: 'Kids to bed' } : m
    out.push(own)
    bed = evening && !own.twins ? own : null
  }
  return out
}

const endOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59)

export const LANTERNS = 3
export interface Lantern { key: string; itemId?: string; title: string; done: boolean; tag?: string; /** "Was due Wed, Dec 16". */ note?: string; /** Not for everyone's eyes. */ secret: boolean; learned?: Habit }
export interface AwayRow { id: string; title: string; kind: 'hidden' | 'due' | 'soon' | 'task' | 'routine'; note?: string; /** Nothing to do with the people picked. */ other?: true }
export interface Sorted { items: TimelineItem[]; todo: TimelineItem[]; lanterns: TimelineItem[]; away: AwayRow[] }

/** What was brought back: a routine for good, a to-do for that day. */
export interface Kept { routine: (routineId: string) => boolean; task: (itemId: string) => boolean }

/** Which of the day's saved things are in front of them. A thing the draft
 *  touches always is: they just talked about it. */
export function sortDay({ items: everything, todo: loose, use, kept, touched, hid, theirs = () => true, day, isToday, now }: {
  items: readonly TimelineItem[]; todo: readonly TimelineItem[]; use: RoutineUse; kept: Kept
  touched: (item: TimelineItem) => boolean; day: Date; isToday: boolean; now: Date
  /** They hid it from their own timeline. */
  hid?: (item: TimelineItem) => boolean
  /** People are picked, and it is for or about one of them. */
  theirs?: (item: TimelineItem) => boolean
}): Sorted {
  const away: AwayRow[] = []
  const gone = (i: TimelineItem) => !!hid?.(i) && !touched(i) && !!away.push({ id: i.id, title: i.title, kind: 'hidden', note: isRoutineItem(i) ? 'Every time' : 'This day' })
  const items = everything.filter((i) => !gone(i)), todo = loose.filter((i) => !gone(i))
  const show = (i: TimelineItem) => !isRoutineItem(i) || touched(i) || inUse(i, use, now, kept.routine)
  const timed = items.filter((i) => show(i) || (away.push({ id: i.id, title: i.title, kind: 'routine', note: i.startTime ? formatTimeLong(i.startTime) : undefined }), false))

  // Without a time: a deadline stays until it is done; a day that passed
  // without one drops off ("Let it drop off", Scott, 2027-01-02).
  const rank = (i: TimelineItem): number | null => {
    if (touched(i) || kept.task(i.id)) return 0
    const t = i.originalTask
    if (!t || !isToday) return 2
    const late = t.completed ? null : lateSince(t, day)
    if (t.dueOn && !t.completed) return late ? 3 : t.dueOn <= endOf(day) ? 1 : 2
    return late ? null : 2
  }
  const tasks: { i: TimelineItem; r: number; since: number }[] = []
  for (const i of todo) {
    if (i.type === 'event') continue
    if (isRoutineItem(i)) {
      if (touched(i) || (theirs(i) && (i.originalRoutine?.show_on_day_grid || (i.originalRoutine && kept.routine(i.originalRoutine.id))))) tasks.push({ i, r: 0, since: 0 })
      else if (!i.completed) away.push({ id: i.id, title: i.title, kind: 'routine' })
      continue
    }
    const r = rank(i)
    if (r === null) { away.push({ id: i.id, title: i.title, kind: 'task', note: i.originalTask ? noteOf(i, day) : undefined }); continue }
    // Done things leave the sky, unless this very draft says so.
    if (i.completed && !touched(i)) continue
    if (!touched(i) && !theirs(i)) { away.push({ id: i.id, title: i.title, kind: 'task', note: noteOf(i, day) }); continue }
    tasks.push({ i, r, since: i.originalTask?.dueOn?.getTime() ?? 0 })
  }
  // Someone else is part of work and family things: those before your own.
  const own = (i: TimelineItem) => (i.context === 'personal' ? 1 : 0)
  tasks.sort((a, b) => a.r - b.r || own(a.i) - own(b.i) || a.since - b.since)
  const must = tasks.filter((t) => t.r === 0).length, front = Math.max(LANTERNS, must)
  const lanterns = tasks.slice(0, front).map((t) => t.i)
  const rest: AwayRow[] = tasks.slice(front).map(({ i }) => ({ id: i.id, title: i.title, kind: !i.originalTask?.dueOn ? 'task' : i.originalTask.dueOn <= endOf(day) ? 'due' : 'soon', note: noteOf(i, day) }))
  const by = new Map([...everything, ...loose].map((i) => [i.id, i]))
  const rows = [...rest, ...away].map((a): AwayRow => (theirs(by.get(a.id)!) ? a : { ...a, other: true }))
  return { items: timed, todo: [...todo.filter((i) => lanterns.includes(i))], lanterns, away: rows }
}

/** "Was due Wed, Dec 16", or "Due today". */
export function noteOf(i: TimelineItem, day: Date): string | undefined {
  const t = i.originalTask
  if (!t || t.completed) return undefined
  const late = lateSince(t, day)
  const words = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  if (late) return `${late.due ? 'Was due' : 'From'} ${words(late.on)}`
  return t.dueOn ? (t.dueOn.toDateString() === day.toDateString() ? 'Due today' : `Due ${words(t.dueOn)}`) : undefined
}

const DULL = new Set('with from this that then them they your have about after before today morning afternoon evening opens open both kids call time week weeks send ready'.split(' '))
const telling = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !DULL.has(w)))

/** Which moment or lantern a prepared line belongs to: named in full, or at
 *  least two of its telling words. */
export function noteFor<T extends { title: string }>(line: string, things: readonly T[]): T | undefined {
  const named = namedOn(line, things)
  if (named) return named
  const said = telling(line)
  return things.map((t) => ({ t, n: [...telling(t.title)].filter((w) => said.has(w)).length })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n)[0]?.t
}

const length = (ms: number) => {
  const m = Math.round(ms / 60_000), h = Math.floor(m / 60)
  return h && m % 60 ? `${h}h ${m % 60}m` : h ? `${h} hour${h === 1 ? '' : 's'}` : `${m} minute${m === 1 ? '' : 's'}`
}
export const openWords = (from: Date, to: Date) => `${length(to.getTime() - from.getTime())} open`

/** The line under the day's name: what is now, or what is next, for this person. */
export function daySays(moments: readonly Moment[], me: number, now: Date | null): { text: string; strong?: string } {
  const mine = moments.filter((m) => m.who.includes(me) && !m.card.done)
  if (!now) {
    const n = mine.length
    return n ? { text: n === 1 ? 'One thing has a time.' : `${n} things have a time.` } : { text: 'The whole day is', strong: 'open.' }
  }
  const on = mine.filter((m) => m.card.hasEnd && m.start <= now && now < m.end).at(-1)
  if (on) return { text: on.title, strong: `until ${formatTimeLong(on.end)}.` }
  const next = mine.find((m) => m.start > now)
  if (!next) return { text: 'Nothing more', strong: 'has a time today.' }
  const wait = next.start.getTime() - now.getTime()
  return wait <= 90 * 60_000 ? { text: next.title, strong: `in ${length(Math.max(60_000, wait))}.` } : { text: 'Open', strong: `until ${formatTimeLong(next.start)}.` }
}
