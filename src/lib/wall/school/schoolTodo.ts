// What school still wants, for the kitchen wall's town (Scott, 2026-12-16:
// "school work from the digest remains very important"; an item "has to be
// checked off to leave the to-do view"). Homework, papers and school errands
// are tasks, so they stay until ticked, late or not. What a digest asks and
// nobody has made a task of yet is listed last, without a tick, until its day
// has passed: it never pushes work that's owed off the screen. PURE: `now` comes in.
import type { FamilyMember } from '@/types/family'
import type { V1Kid } from '@/components/wall-v2/activity/kioskHomeTypes'
import type { SchoolDigest } from '@/lib/schoolDigest/schoolDigests'
import { isHot, type TownNote } from '@/lib/town/townNotes'
import { sameSchoolThing, schoolOrder, type SchoolAhead } from './schoolAhead'

export type SchoolGroup = 'Today' | 'Tomorrow' | 'Still open' | 'Coming up' | 'Also in the digest'
export interface SchoolTodo {
  key: string
  title: string
  /** "Thu", "Was due Monday": only what the group's name doesn't say. */
  note: string | null
  dueOn?: Date | null
  group: SchoolGroup
  /** Each child who still owes it, and the task their letter ticks. */
  kids: { member: FamilyMember; taskId: string }[]
  /** The tasks behind one no child owns (a parent's errand): one tick for all. */
  ids: string[]
}

const GROUPS: SchoolGroup[] = ['Today', 'Tomorrow', 'Still open', 'Coming up', 'Also in the digest']
const dayNo = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The school rooms an errand can hang in; Clubs are not school work. */
const ROOMS = new Set(['school', 'soff'])

export function schoolTodo(input: { kids: V1Kid[]; notes: TownNote[]; ahead: SchoolAhead[]; loose?: NonNullable<V1Kid['homework']>; now: Date }): SchoolTodo[] {
  const { kids, notes, ahead, now } = input
  const out: (SchoolTodo & { order: number })[] = []
  const place = (due: string | null, on: Date | null | undefined, late: boolean): Pick<SchoolTodo, 'group' | 'note'> & { order: number } => {
    const days = on ? dayNo(on) - dayNo(now) : null
    if (late || (days != null && days < 0)) return { group: 'Still open', note: on ? `Was due ${on.toLocaleDateString('en-US', days! > -7 ? { weekday: 'long' } : { month: 'long', day: 'numeric' })}` : 'Late', order: days ?? -1 }
    if (due === 'Today' || days === 0) return { group: 'Today', note: null, order: 0 }
    if (due === 'Tomorrow' || days === 1) return { group: 'Tomorrow', note: null, order: 1 }
    return { group: 'Coming up', note: on ? on.toLocaleDateString('en-US', days! < 7 ? { weekday: 'long' } : { weekday: 'long', month: 'long', day: 'numeric' }) : due, order: days ?? 60 }
  }
  for (const k of kids) {
    const mine = [
      ...(k.homework ?? []).map((h) => ({ id: h.id, title: h.title, dueOn: h.dueOn, ...place(h.due, h.dueOn, h.late) })),
      ...(k.papers ?? []).filter((x) => !x.done).map((x) => ({ id: x.id, title: x.title, dueOn: x.dueOn, ...place(x.due, x.dueOn, x.late) })),
    ]
    for (const { id, title, ...at } of mine) {
      const row = out.find((r) => same(r.title, title) && r.group === at.group && r.note === at.note && r.dueOn?.getTime() === at.dueOn?.getTime())
      if (row) { if (!row.kids.some((x) => x.member.id === k.member.id)) row.kids.push({ member: k.member, taskId: id }) }
      else out.push({ key: id, title, ...at, kids: [{ member: k.member, taskId: id }], ids: [] })
    }
  }
  for (const h of input.loose ?? []) out.push({ key: h.id, title: h.title, dueOn: h.dueOn, ...place(h.due, h.dueOn, h.late), kids: [], ids: [h.id] })
  // An errand for later waits in the building until the day before.
  for (const n of notes) {
    if (!n.place || !ROOMS.has(n.place) || !isHot(n)) continue
    if (n.scheduledFor && dayNo(n.scheduledFor) - dayNo(now) > 1) continue
    if (out.some((r) => same(r.title, n.title) || r.kids.some((k) => k.taskId === n.id))) continue
    out.push({ key: n.id, title: n.title, dueOn: n.scheduledFor, ...(n.scheduledFor ? place(null, n.scheduledFor, n.late) : { group: 'Coming up' as const, note: 'This week', order: 5 }), kids: [], ids: [n.id] })
  }
  for (const a of ahead) {
    if (a.optional || out.some((r) => sameSchoolThing(r.title, a.title))) continue
    out.push({ key: `digest-${a.title}`, title: a.title, group: 'Also in the digest', note: a.when, order: schoolOrder(a), kids: [], ids: [] })
  }
  return out
    .sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || a.order - b.order)
    .map(({ order: _order, ...row }) => row)
}

/** One child's tick on a task both may owe: the others keep theirs, and the
 *  last one finishes it. Undone, the child owes it again. Grown-ups on the
 *  task stay on it. */
export function kidTick(task: { completed: boolean; assignedTo: string | null; assignedToAll: string[] | null }, kidIds: string[], kidId: string, done: boolean): { completed: boolean; assignedTo?: string | null; assignedToAll?: string[] } {
  const all = task.assignedToAll?.length ? task.assignedToAll : task.assignedTo ? [task.assignedTo] : []
  const adults = all.filter((id) => !kidIds.includes(id))
  const named = all.filter((id) => kidIds.includes(id))
  // A task with no child on it is everyone's, as the wall shows it.
  const owing = task.completed ? [] : named.length ? named : kidIds
  const left = done ? owing.filter((id) => id !== kidId) : [...owing.filter((id) => id !== kidId), kidId]
  if (!left.length) return { completed: true }
  const next = [...adults, ...left]
  return { completed: false, assignedToAll: next, assignedTo: task.assignedTo && !next.includes(task.assignedTo) ? next[0] : task.assignedTo }
}

export interface DigestLine { text: string; bad: boolean }
/** When the 5pm digest is this late, the wall says so. */
const DUE = 17 * 60 + 45

/** "Digest in at 5:03", or that it never came: the wall says it out loud
 *  rather than looking done (the feed once stopped for two weeks unseen). */
export function digestLine(digests: SchoolDigest[] | undefined, now: Date): DigestLine | null {
  if (!digests) return null
  const last = digests[0]
  if (!last) return { text: 'No school digest to read. Check ClassDojo.', bad: true }
  const at = last.createdAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '')
  const [y, m, d] = last.date.split('-').map(Number)
  const ago = dayNo(now) - dayNo(new Date(y, m - 1, d))
  if (ago <= 0) return { text: `Digest in at ${at}`, bad: false }
  if (ago === 1 && now.getHours() * 60 + now.getMinutes() < DUE) return { text: 'Next digest at 5:00', bad: false }
  const day = new Date(y, m - 1, d).toLocaleDateString('en-US', ago < 7 ? { weekday: 'long' } : { month: 'long', day: 'numeric' })
  return { text: `No digest since ${day}. Check ClassDojo. These are still open:`, bad: true }
}

/** Each thing once: what School lists is School's, so the Overview's other
 *  lists leave it out (by its tasks, or by its name). */
export function schoolOwns(school: SchoolTodo[]): (r: { key: string; title: string; ids: string[] }) => boolean {
  const ids = new Set(school.flatMap((s) => [...s.ids, ...s.kids.map((k) => k.taskId)]).map((id) => `task-${id}`))
  const names = new Set(school.map((s) => s.title.trim().toLowerCase()))
  return (r) => ids.has(r.key) || (r.ids.length > 0 && r.ids.every((id) => ids.has(id))) || names.has(r.title.trim().toLowerCase())
}
