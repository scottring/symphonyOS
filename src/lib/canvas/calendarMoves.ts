// src/lib/canvas/calendarMoves.ts
//
// Appointments on a draft (event_move). They live on the person's real
// calendar, outside the database journal that covers the rest of a draft, so
// they are moved first and put back if anything after them fails. Undo puts
// everything back: the rows by their receipt, the appointments by hand.

import type { ApplyResult } from './applyChangeSet'
import { isQuestion, opWhen, type ChangeOp, type ChangeSet } from './changeCard'

export interface CalendarWriter {
  update: (e: { eventId: string; calendarId?: string; startTime: Date; endTime: Date }) => Promise<void>
  /** The appointment's start as the page has it now; undefined = not loaded. */
  startOf: (eventId: string) => Date | undefined
}

const isMove = (op: ChangeOp) => op.op === 'event_move'

export function moveTimes(op: ChangeOp): { from: { start: Date; end: Date }; to: { start: Date; end: Date } } {
  const from = { start: new Date(op.seen!), end: new Date(op.seenEnd!) }
  const start = opWhen(op)!
  const length = op.minutes ? op.minutes * 60_000 : from.end.getTime() - from.start.getTime()
  return { from, to: { start, end: new Date(start.getTime() + length) } }
}

export async function applyWithCalendar(set: ChangeSet, rest: (set: ChangeSet) => Promise<ApplyResult>, calendar: CalendarWriter): Promise<ApplyResult> {
  const moves = set.ops.filter((op) => isMove(op) && !isQuestion(op))
  if (!moves.length) return rest(set)
  const others = set.ops.filter((op) => !isMove(op))
  // Someone moved it since the draft was drawn: refuse before writing.
  for (const op of moves) {
    const now = calendar.startOf(op.eventId!)?.getTime()
    const { from, to } = moveTimes(op)
    if (now !== undefined && now !== from.start.getTime() && now !== to.start.getTime()) return { ok: false, reason: 'stale', title: op.title }
  }
  const moved: ChangeOp[] = []
  const putBack = async () => {
    let ok = true
    for (const op of [...moved].reverse()) {
      const { from } = moveTimes(op)
      try { await calendar.update({ eventId: op.eventId!, calendarId: op.calendarId, startTime: from.start, endTime: from.end }) } catch { ok = false }
    }
    return ok
  }
  const failed = async (kept: string[]): Promise<ApplyResult> => {
    const reverted = await putBack()
    return { ok: false, reason: 'failed', reverted: reverted && !kept.length, kept: reverted ? kept : [...kept, ...moved.map((op) => op.eventId!)] }
  }
  for (const op of moves) {
    const { to } = moveTimes(op)
    // Counted before the reply: a lost reply may still have moved it.
    moved.push(op)
    try { await calendar.update({ eventId: op.eventId!, calendarId: op.calendarId, startTime: to.start, endTime: to.end }) } catch { return failed([]) }
  }
  const ids = moves.map((op) => op.eventId!)
  if (!others.some((op) => !isQuestion(op))) return { ok: true, ids, undo: putBack }
  const result = await rest({ ...set, ops: others })
  if (!result.ok) {
    if (result.reason === 'stale') { const back = await putBack(); return back ? result : { ok: false, reason: 'failed', reverted: false, kept: ids } }
    // "Check save" can still recover the rows; the appointments are set to
    // the same time again then, so leave them where the draft put them.
    if (result.recoverable) return result
    return failed(result.kept)
  }
  return { ok: true, ids: [...ids, ...result.ids], undo: async () => { const rows = await result.undo(); const events = await putBack(); return rows && events } }
}
