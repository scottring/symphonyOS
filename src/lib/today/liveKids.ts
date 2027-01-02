// The kids in the day's picture (Scott, 2027-01-01): what changes for a kid
// stands in time order beside the parent's own things, in the same painted
// rooms, with the exact words the kid will read. PURE.

import { dayLines, kidLines, OUTCOME_WORDS, partChanges, type KidChange } from '@/lib/canvas/kidWords'
import type { ChangeOp } from '@/lib/canvas/changeCard'
import { addDays, sortBlocks, type KidDay, type KidDayBlock, type KidDayDraft, type KidMark } from '@/lib/kids/kidDay'
import type { DealOutcome, KidDeal } from '@/lib/kids/kidDeals'
import { partRoom } from '@/lib/kids/kidPicture'
import type { LiveCard } from './liveDay'

/** A kid, and their plan for the day on screen as saved, if there is one. */
/** How saving a whole plan went: `changed` when it moved since it was opened. */
export type KidSave = 'saved' | 'changed' | 'failed'
export interface LiveKidDay { id: string; name: string; /** Their bedroom on the town map. */ room: string; plan?: KidDay
  /** The days beside it and the deals: both can add to the same screen time. */
  near?: KidDay[]; deals?: KidDeal[]
  /** Saved at once, like a tick; true when it went in. Null takes it back. */
  mark?: (blockId: string, minutes: KidMark | null) => Promise<boolean>
  close?: (dealId: string, outcome: DealOutcome | null) => Promise<boolean>
  /** The plan as changed by hand, over the one that was open (null: none). */
  save?: (plan: KidDayDraft, over: KidDayDraft | null) => Promise<KidSave>
}
export interface LiveKidNote { key: string; title: string; lines: string[]; /** The kid never sees this one. */ hidden: boolean }

const at = (ymd: string, hhmm: string) => {
  const [y, m, d] = ymd.split('-').map(Number), [h, min] = hhmm.split(':').map(Number)
  return new Date(y, m - 1, d, h, min)
}
const card = (kidId: string, name: string, room: string, ymd: string, b: KidDayBlock, until: string | null, tag: string | null): LiveCard => {
  const start = at(ymd, b.start), end = until ? at(ymd, until) : null
  return {
    kind: 'card', key: `kid-${kidId}-${b.id}`, title: b.what, detail: b.goal, start, end: end ?? new Date(start.getTime() + 30 * 60_000), hasEnd: !!end,
    room: partRoom(b.what, room), small: !tag, done: false, drafted: !!tag, tag: tag ? `${name} · ${tag}` : name, kid: name, ...(tag ? { tone: 'changed' as const } : {}),
  }
}

/** Two kids doing the same thing at the same time share one card (Scott,
 *  2027-01-01). Where their words or what changed differ, it says whose is whose. */
function together(cards: readonly LiveCard[]): LiveCard[] {
  const groups = new Map<string, LiveCard[]>()
  for (const c of cards) {
    const k = `${c.start.getTime()} ${c.title.trim().toLowerCase()}`
    groups.set(k, [...(groups.get(k) ?? []), c])
  }
  return [...groups.values()].map((g) => {
    if (g.length === 1) return g[0]
    const names = g.map((c) => c.kid!), who = `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
    const change = (c: LiveCard) => (c.tag === c.kid ? '' : c.tag!.slice(c.kid!.length + 3))
    const same = (of: (c: LiveCard) => string) => g.every((c) => of(c) === of(g[0]))
    return {
      ...(g.find((c) => !c.small) ?? g[0]), key: g[0].key, kid: who, hasEnd: g.every((c) => c.hasEnd), end: new Date(Math.max(...g.map((c) => c.end.getTime()))),
      detail: same((c) => c.detail) ? g[0].detail : g.filter((c) => c.detail).map((c) => `${c.kid}: ${c.detail}`).join(' '),
      tag: !same(change) ? g.map((c) => c.tag).join(', ') : change(g[0]) ? `${who} · ${change(g[0])}` : who,
    }
  })
}

/** The kids' cards for this day: what changes, and everything when `all`. */
export function kidCards(ops: readonly ChangeOp[], ymd: string, kids: readonly LiveKidDay[], all: boolean): LiveCard[] {
  const changed = ops.flatMap((o) => (o.kid?.kind === 'day' && o.kid.day === ymd && !o.question ? [o.kid] : []))
  const roomOf = (id: string) => kids.find((k) => k.id === id)?.room ?? 'kroom'
  return together([
    ...changed.flatMap((c) => partChanges(c).map((p) => card(c.kidId, c.kidName, roomOf(c.kidId), ymd, p.block, p.until, p.tag))),
    ...(all ? kids.flatMap((k) => {
      const draft = changed.find((c) => c.kidId === k.id)
      const blocks = draft ? draft.plan!.blocks : sortBlocks(k.plan?.blocks ?? []), shown = new Set(draft ? partChanges(draft).map((p) => p.block.id) : [])
      return blocks.flatMap((b, i) => (shown.has(b.id) ? [] : [card(k.id, k.name, k.room, ymd, b, blocks[i + 1]?.start ?? null, null)]))
    }) : []),
  ])
}

const dayWord = (day: string, today: string) => (day === today ? 'today' : day === addDays(today, 1) ? 'tomorrow' : day)
/** What the kids' changes say that no card on this day shows. */
export function kidNotes(ops: readonly ChangeOp[], ymd: string, today: string): LiveKidNote[] {
  return ops.flatMap((o) => {
    const c: KidChange | undefined = o.kid
    if (!c || o.question) return []
    const note = (title: string, lines: string[], hidden = false) => (lines.length ? [{ key: o.key, title, lines, hidden }] : [])
    if (c.kind === 'day') return c.day === ymd ? note(`${c.kidName}’s day`, dayLines(c)) : note(`${c.kidName}’s day, ${dayWord(c.day, today)}`, kidLines(c))
    if (c.kind === 'deal') return note(`${c.kidName}’s deal ${dayWord(c.day, today)}: ${c.deal!.title}`, kidLines(c))
    if (c.kind === 'outcome') return note(`${c.kidName}’s deal: ${c.deal!.title}`, [OUTCOME_WORDS[c.outcome!]])
    return note(`A note about ${c.kidName}’s day`, kidLines(c), true)
  })
}

/** "Say to NAME: …" on a line of its own (LIVE_KIDS_PROMPT): the words for a
 *  hard minute, shown large. The newest answer's only. */
export function sayTo(reply: string): { name: string; words: string } | null {
  const m = /(?:^|[.!?][ \t]+)[ \t>*_]*say to ([^\n:]{1,40}):[*_ \t]*(\S[^\n]*)$/im.exec(reply)
  const words = m?.[2].replace(/^["“*_]+|["”*_]+$/g, '').trim()
  return m && words ? { name: m[1].replace(/[*_]/g, '').trim(), words } : null
}

const IDEA = /^[ \t>*_\-\d.)]*idea(?: \d)?:[*_ \t]*(\S[^\n]*)$/gim
/** "Idea: …" lines (LIVE_KIDS_REWARDS_PROMPT), each one to tap, and the reply
 *  without them. The newest answer's only. */
export function ideasIn(reply: string): { ideas: string[]; rest: string } {
  const ideas = [...reply.matchAll(IDEA)].map((m) => m[1].replace(/[*_]+/g, '').trim()).filter(Boolean).slice(0, 4)
  return { ideas, rest: ideas.length ? reply.replace(IDEA, '').trim() : reply }
}
