// A kid's day, hour by hour (Scott, 2026-12-31). A grown-up starts a day; the
// kid's tablet shows what is now, what is next and what comes tomorrow. Each
// hour a grown-up marks 0, 10 or 20 minutes of screen time:
//   20 on their own · 10 with a reminder, or tried again · 0 a hard hour.
// A part can count for more (40 or 60; with help is half), or earn a prize too.
// Minutes earned are kept: nothing here takes any away. They count for the
// same day, or after an outing for the next one, up to two hours a day.
// PURE: the clock comes in.

export const DAY_CAP = 120
/** What a part can be worth, done on their own. 20 is the usual; a parent can
 *  make one count for more (Scott, 2027-01-02). */
export const WORTHS = [20, 40, 60] as const
export type KidWorth = (typeof WORTHS)[number]
/** The minutes one part really earned: none, half its worth, or all of it. */
export type KidMark = 0 | 10 | 20 | 30 | 40 | 60
/** How a part went, whatever it is worth. */
export type KidHow = 'own' | 'help' | 'hard'
export const HOW_MEANING: Record<KidHow, string> = {
  own: 'On their own.',
  help: 'Needed a reminder, or tried again.',
  hard: 'A hard hour. The next one starts fresh.',
}
export const worthOf = (b: Pick<KidDayBlock, 'worth'>): KidWorth => b.worth ?? 20
/** What can be marked on a part, hard first. */
export const marksFor = (b: Pick<KidDayBlock, 'worth'>): KidMark[] => [0, (worthOf(b) / 2) as KidMark, worthOf(b)]
export const howOf = (b: Pick<KidDayBlock, 'worth'>, m: KidMark): KidHow => (m === 0 ? 'hard' : m >= worthOf(b) ? 'own' : 'help')

export interface KidDayBlock {
  id: string
  /** 'HH:MM' */
  start: string
  what: string
  /** What it looks like, in the kid's words. */
  goal: string
  /** Can this one earn minutes? Bed and coming home can't. */
  earns: boolean
  /** Only when it isn't the usual 20. */
  worth?: KidWorth
  /** Something that isn't screen time, earned with it, in the kid's words. */
  prize?: string
}
/** The two above as kept on a part: left out when they are the usual. */
export const extrasOf = (worth: unknown, prize: unknown): Pick<KidDayBlock, 'worth' | 'prize'> => ({
  ...(worth === 40 || worth === 60 ? { worth } : {}), ...(typeof prize === 'string' && prize.trim() ? { prize: prize.trim().slice(0, 80) } : {}),
})
/** The same words, time and reward. */
export const samePart = (a: KidDayBlock | undefined, b: KidDayBlock) => !!a && a.start === b.start && a.what === b.what && a.goal === b.goal && a.earns === b.earns && worthOf(a) === worthOf(b) && (a.prize ?? '') === (b.prize ?? '')

export interface KidDay {
  /** 'YYYY-MM-DD' */
  day: string
  blocks: KidDayBlock[]
  /** The day the minutes are for: `day` or the one after. */
  earnsFor: string
  tomorrow: string
  marks: Record<string, KidMark>
}

export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const at = new Date(y, m - 1, d + n)
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
}

export function hhmm(now: Date): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

/** "5:00", and "Noon" for 12:00. */
export function blockClock(start: string): string {
  const [h, m] = start.split(':').map(Number)
  if (h === 12 && m === 0) return 'Noon'
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`
}

export function sortBlocks(blocks: KidDayBlock[]): KidDayBlock[] {
  return [...blocks].sort((a, b) => a.start.localeCompare(b.start))
}

let seq = 0
export function newBlockId(): string {
  seq += 1
  return `b${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

const block = (start: string, what: string, goal: string, earns = true): KidDayBlock => ({ id: newBlockId(), start, what, goal, earns })

export type KidDayKind = 'long' | 'evening'

/** A first plan to change as needed. Started part-way through today, it leaves
 *  out what is already over. `now` null: the plan is for another day. */
export function starterBlocks(kind: KidDayKind, now: Date | null): KidDayBlock[] {
  const clock = now ? hhmm(now) : null
  if (kind === 'evening') {
    const home = clock && clock > '16:30' ? clock : '16:30'
    const rest = [
      block('17:00', 'Play outside', 'When it’s time to stop, I finish and come in.'),
      block('18:00', 'Dinner', 'I use my regular voice and clear my place.'),
      block('19:00', 'Game or book, then pajamas', 'I pick something calm and get ready for bed.'),
      block('20:00', 'Bed', '', false),
    ].filter((b) => b.start > home)
    return [block(home, 'Snack and quiet time', 'I can just be home.', false), ...rest]
  }
  const all = [
    block('09:00', 'Outside time', 'I come in when it’s time.'),
    block('10:00', 'Make or build something', 'I pick a project and put it away after.'),
    block('11:00', 'My choice, no screens', 'I find something to do.'),
    block('12:00', 'Lunch', 'I use my regular voice and clear my place.'),
    block('13:00', 'Reading', 'I pick a book and read.'),
    block('14:00', 'Outside time', 'I come in when it’s time.'),
    block('15:00', 'My choice, no screens', 'I find something to do.'),
    block('16:00', 'Help and tidy up', 'I do my part.'),
    block('17:00', 'Screen time', 'I use the minutes I earned.', false),
  ]
  if (!clock) return all
  return all.filter((_, i) => i === all.length - 1 || all[i + 1].start > clock)
}

/** Another day's plan as a new one: same hours and words, nothing marked. */
export function copyBlocks(from: KidDay): KidDayBlock[] {
  return sortBlocks(from.blocks).map((b) => ({ ...b, id: newBlockId() }))
}

export interface KidDayNow {
  current: KidDayBlock | null
  /** 'HH:MM' the current one ends: the next one's start. */
  until: string | null
  next: KidDayBlock[]
}

/** What is happening at `now` on the plan's own day. */
export function dayAt(blocks: KidDayBlock[], now: Date): KidDayNow {
  const clock = hhmm(now)
  const sorted = sortBlocks(blocks)
  const started = sorted.filter((b) => b.start <= clock)
  const next = sorted.filter((b) => b.start > clock)
  return { current: started.at(-1) ?? null, until: next[0]?.start ?? null, next }
}

/** Minutes marked on this day, whichever day they are for. */
export function earnedOn(day: KidDay | null): number {
  if (!day) return 0
  const ids = new Set(day.blocks.filter((b) => b.earns).map((b) => b.id))
  return Object.entries(day.marks).reduce((n, [id, m]) => n + (ids.has(id) ? m : 0), 0)
}

/** Screen time for `ymd`: that day's own minutes, the evening before's saved
 *  for it and any deals kept (`extra`), up to two hours. */
export function minutesFor(ymd: string, days: KidDay[], extra: { earnsFor: string; minutes: number }[] = []): number {
  const marked = days.reduce((n, d) => n + (d.earnsFor === ymd ? earnedOn(d) : 0), 0)
  return Math.min(DAY_CAP, extra.reduce((n, e) => n + (e.earnsFor === ymd ? e.minutes : 0), marked))
}

/** Should the tablet open on the day? From an hour before it starts until its
 *  last part begins (bed: the go-to-sleep list takes over). */
export function dayLeads(day: KidDay | null, now: Date): boolean {
  if (!day || day.blocks.length === 0) return false
  const sorted = sortBlocks(day.blocks)
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const at = min(hhmm(now))
  return at >= min(sorted[0].start) - 60 && at < min(sorted[sorted.length - 1].start)
}

/** Why a plan can't be saved yet, or null. */
export function planProblem(blocks: KidDayBlock[]): string | null {
  if (blocks.length === 0) return 'Add at least one part to the day.'
  if (blocks.some((b) => !/^\d{2}:\d{2}$/.test(b.start))) return 'Give every part a time.'
  if (blocks.some((b) => !b.what.trim())) return 'Say what happens in every part.'
  if (new Set(blocks.map((b) => b.start)).size !== blocks.length) return 'Two parts start at the same time.'
  return null
}

/** Rows from the server, read defensively. */
export function readBlocks(raw: unknown): KidDayBlock[] {
  if (!Array.isArray(raw)) return []
  return sortBlocks(raw.flatMap((b) => {
    if (!b || typeof b !== 'object') return []
    const { id, start, what, goal, earns, worth, prize } = b as Record<string, unknown>
    if (typeof id !== 'string' || typeof start !== 'string' || !/^\d{2}:\d{2}$/.test(start) || typeof what !== 'string') return []
    return [{ id, start, what, goal: typeof goal === 'string' ? goal : '', earns: earns !== false, ...extrasOf(worth, prize) }]
  }))
}

/** A change being talked through or typed, before it is saved. */
export interface KidDayDraft {
  blocks: KidDayBlock[]
  tomorrow: string
  earnsFor: string
  marks: Record<string, KidMark>
}

const MAX_BLOCKS = 24

/** The day Symphony drew, checked against the one on screen. An hour already
 *  marked stays as it was planned, and keeps at least the minutes it earned:
 *  nothing said to Symphony takes minutes away. Null when it can't be used. */
export function draftFromTalk(raw: unknown, before: KidDayDraft, day: string): { reply: string; draft: KidDayDraft } | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!Array.isArray(r.blocks) || typeof r.reply !== 'string' || !r.reply.trim()) return null
  const known = new Map(before.blocks.map((b) => [b.id, b]))
  const marks = { ...before.marks }
  const out = new Map<string, KidDayBlock>()
  const blocks: KidDayBlock[] = []
  for (const item of r.blocks) {
    const b = (item ?? {}) as Record<string, unknown>
    const start = typeof b.start === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.start) ? b.start : null
    const what = typeof b.what === 'string' ? b.what.trim().slice(0, 80) : ''
    if (!start || !what) return null
    const was = typeof b.id === 'string' && !out.has(b.id) ? known.get(b.id) : undefined
    const next: KidDayBlock = was && was.id in before.marks ? was : {
      id: was?.id ?? newBlockId(), start, what,
      goal: typeof b.goal === 'string' ? b.goal.trim().slice(0, 140) : '', earns: b.earns !== false, ...extrasOf(was?.worth, was?.prize),
    }
    const m = marksFor(next).find((x) => x === b.minutes)
    if (next.earns && m !== undefined) marks[next.id] = Math.max(m, marks[next.id] ?? 0) as KidMark
    out.set(next.id, next)
    blocks.push(next)
  }
  for (const b of before.blocks) if (b.id in before.marks && !out.has(b.id)) blocks.push(b)
  // An hour that stayed put wins its time over anything moved onto it.
  const kept = new Set<string>()
  const settled = blocks.filter((b) => b.id in before.marks)
  settled.forEach((b) => kept.add(b.start))
  const all = [...settled, ...blocks.filter((b) => !(b.id in before.marks) && !kept.has(b.start) && !!kept.add(b.start))]
  if (all.length === 0 || all.length > MAX_BLOCKS) return null
  return {
    reply: r.reply.trim().slice(0, 600),
    draft: {
      blocks: sortBlocks(all),
      tomorrow: typeof r.tomorrow === 'string' ? r.tomorrow.trim().slice(0, 200) : before.tomorrow,
      // Which day the minutes are for is settled once any are marked.
      earnsFor: Object.keys(before.marks).length > 0 ? before.earnsFor : r.earns_for === 'tomorrow' ? addDays(day, 1) : r.earns_for === 'today' ? day : before.earnsFor,
      marks,
    },
  }
}

/** Parts that are new or different from the saved plan, by id. */
export function changedBlocks(saved: KidDayDraft, draft: KidDayDraft): Set<string> {
  const was = new Map(saved.blocks.map((b) => [b.id, b]))
  return new Set(draft.blocks.filter((b) => {
    return !samePart(was.get(b.id), b) || saved.marks[b.id] !== draft.marks[b.id]
  }).map((b) => b.id))
}
