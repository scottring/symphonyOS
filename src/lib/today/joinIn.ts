// src/lib/today/joinIn.ts
//
// Who is on a thing after someone's line is pulled onto it, or off it, and
// what can't be changed that way.

import type { ChangeOp } from '@/lib/canvas/changeCard'
import type { TimelineItem } from '@/types/timeline'
import { addKey } from './liveDay'
import { whoFor, type Moment, type Person } from './magicDay'
import { shortTitle } from './shortTitle'

/** The new thing in the draft this card stands for. */
export const draftAdd = (m: Moment, ops: readonly ChangeOp[]) => (m.card.itemId ? undefined : ops.find((o) => o.op === 'add' && addKey(o.title) === m.card.key))

/** Why a line can't be pulled onto it or off it, in words to show; null when
 *  it can. Only one thing of its own has people to change here. */
export function whyNot(m: Moment, item: TimelineItem | undefined, ops: readonly ChangeOp[]): string | null {
  const what = `“${shortTitle(m.card.title)}”`
  if (m.learned) return `${what} is only an idea so far. Tap it to put it on the day first.`
  if (m.card.done) return `${what} is already done.`
  if (m.card.itemId && m.card.drafted) return `${what} has a change waiting. Keep it or undo it first.`
  const own = !m.steps && !m.screen && (m.card.itemId ? item?.type === 'task' || item?.type === 'event' || item?.type === 'routine' : !!draftAdd(m, ops))
  return own ? null : `Tell me in words who should be part of “${shortTitle(m.title)}”.`
}

/** The draft's new thing, for these people. The first is its ordinary
 *  assignee too, as the server sends it. */
export function forPeople(op: ChangeOp, ids: readonly string[], people: readonly Person[]): ChangeOp {
  const names = ids.map((id) => people.find((p) => p.id === id)?.name ?? ''), many = ids.length > 1
  return { ...op, assignee: ids[0], assigneeName: names[0], assignees: many ? [...ids] : undefined, assigneeNames: many ? names : undefined }
}

export type Joined = { ids: string[] } | { say: string }

export function peopleAfter(m: Moment, who: number, on: boolean, people: readonly Person[], meId: string | null | undefined): Joined {
  const p = people[who], ids = m.who.map((i) => people[i].id), what = shortTitle(m.card.title)
  if (on) return { ids: ids.includes(p.id) ? ids : people.filter((x) => x.id === p.id || ids.includes(x.id)).map((x) => x.id) }
  const left = ids.filter((id) => id !== p.id)
  if (!left.length) return { say: `Someone has to be on “${what}”. Add another person first.` }
  if (m.parts.some((x) => x.kidId === p.id)) return { say: `${p.name} has a goal there. Tell me what ${p.name} is doing instead.` }
  // A name on the card puts its person there, whatever is saved beside it.
  if (whoFor(m.card, left, people, meId).includes(p.id)) return { say: `The name “${what}” still puts ${p.name} on it. Tell me a new name for it.` }
  return { ids: left }
}
