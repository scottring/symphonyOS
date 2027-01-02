// src/lib/today/plainEntry.ts
//
// A plain entry on the day page, read here instead of by the AI (Scott,
// 2027-01-02: "make it so that it doesn't require an API call with paid
// tokens every time I enter something into the timeline"). "Family walk
// 8am-930am", "move reading to 6pm", "kite practice is not happening
// tonight": a new thing, a new time, or something off the day. It writes the
// same draft rows the AI would, so Keep and Undo work as they always do.
//
// Anything it is not sure of returns null and goes to Symphony: a question,
// another day, a person by name, two things at once, a kid's day that would
// have to follow. Wrong and free is worse than right and paid.

import type { ChangeOp } from '@/lib/canvas/changeCard'

export interface PlainThing {
  kind: 'task' | 'event' | 'routine'
  /** The task's id, the calendar's event id, or the routine's id. */
  id: string
  title: string
  start?: Date | null
  end?: Date | null
  allDay?: boolean
  calendarId?: string
  /** A task's updated_at as the page has it, for the check at Keep. */
  seen?: string
  /** Someone with an hour-by-hour day today is on it. */
  kid?: boolean
}

export interface PlainDay {
  /** The day on the page, YYYY-MM-DD. */
  ymd: string
  things: readonly PlainThing[]
  /** What the draft already holds. */
  ops: readonly ChangeOp[]
  /** The household, for something everyone does. Fewer than two: nobody is named. */
  everyone: readonly { id: string; name: string }[]
  /** First names on the page, when they aren't all in `everyone`. */
  names?: readonly string[]
  /** A kid has an hour-by-hour day here: what touches the kids has to go to Symphony. */
  kidPlan: boolean
  /** The time now, when the page shows today: "at 8" in the afternoon means tonight. */
  now?: Date
}

export interface PlainRead {
  /** The whole draft after this entry. Empty when it took the last thing off. */
  ops: ChangeOp[]
  say: string
}

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
const words = (s: string) => norm(s).split(' ').filter(Boolean)

// ── Times ──────────────────────────────────────────────────────────────────

/** "8", "8am", "8:30 pm", "930am", "18:00", "noon". */
const TIME = String.raw`(?:noon|\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?|\d{3,4}\s*(?:a\.?m\.?|p\.?m\.?)?)`

interface Clock { h: number; m: number; half?: 'am' | 'pm' }

function clock(raw: string): Clock | null {
  const s = raw.toLowerCase().replace(/\./g, '').replace(/\s+/g, '')
  if (s === 'noon') return { h: 12, m: 0, half: 'pm' }
  const m = /^(\d{1,2})(?::?(\d{2}))?(am|pm)?$/.exec(s)
  if (!m) return null
  const h = Number(m[1]), min = m[2] ? Number(m[2]) : 0
  if (min > 59 || h > 23) return null
  // "18:00" says which half by itself.
  if (h > 12) return m[3] ? null : { h, m: min, half: 'pm' }
  if (h === 0) return m[3] ? null : { h: 0, m: min, half: 'am' }
  return { h, m: min, ...(m[3] ? { half: m[3] as 'am' | 'pm' } : {}) }
}

const inHalf = (c: Clock, half: 'am' | 'pm') => ((c.h % 12) + (half === 'pm' ? 12 : 0)) * 60 + c.m
/** Minutes after midnight. `lean`: the half of the day the words around it point to.
 *  `near`: for a time that says neither, the half that lands closest to this. */
function minutesOf(c: Clock, lean?: 'am' | 'pm', near?: number): number {
  if (c.h > 12 || c.h === 0) return c.h * 60 + c.m
  if (c.half ?? lean) return inHalf(c, (c.half ?? lean)!)
  if (near !== undefined) return Math.abs(inHalf(c, 'am') - near) <= Math.abs(inHalf(c, 'pm') - near) ? inHalf(c, 'am') : inHalf(c, 'pm')
  // With nothing said: seven to eleven is the morning, twelve to six the afternoon.
  return inHalf(c, c.h >= 7 && c.h <= 11 ? 'am' : 'pm')
}

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const said = (min: number) => {
  const h = Math.floor(min / 60), m = min % 60
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

/** "30 minutes", "an hour", "half an hour", "1.5 hours", "an hour and a half". */
const LENGTH = String.raw`(?:half an hour|an hour and a half|an? hour|\d+(?:\.\d+)?\s*(?:hours?|hrs?|h)|\d+\s*(?:minutes?|mins?|m))`
function lengthOf(raw: string): number | null {
  const s = raw.toLowerCase().trim()
  if (s === 'half an hour') return 30
  if (s === 'an hour and a half') return 90
  if (/^an? hour$/.test(s)) return 60
  const m = /^(\d+(?:\.\d+)?)\s*(h|m)/.exec(s)
  if (!m) return null
  const n = Math.round(Number(m[1]) * (m[2] === 'h' ? 60 : 1))
  return n >= 5 && n <= 720 ? n : null
}

// ── What goes to Symphony ──────────────────────────────────────────────────

/** Another day, or every day: the page shows one. */
const OTHER_DAY = /\b(tomorrow|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|week|weekend|weekends|weekly|daily|every|each|always|next|month|january|february|march|april|june|july|august|september|october|november|december)\b|\b\d{1,2}\/\d{1,2}\b/i
/** Words that make it a question, a wish or a reason, not an entry. */
const NOT_PLAIN = /\b(i|im|ive|id|ill|we|were|weve|me|my|our|us|he|she|they|him|her|them|his|their|you|your|it|its|that|these|those|what|whats|when|where|why|how|which|who|should|could|would|can|cant|may|might|must|please|because|since|if|unless|until|while|after|before|then|also|instead|maybe|or|but|so|idea|ideas|anything|something|everything|nothing|late|early|earlier|sick|tired|bored|rain|raining|let|lets)\b/
/** A sentence about the day, not the name of something on it. */
const SENTENCE = /\b(is|are|was|were|be|will|wont|has|have|had|need|needs|want|wants|coming|going|running|feeling|got|ended|finished|left|arrived|went)\b/
/** Asking for work, or an outing that wants its hours looked up. */
const ASKS = /^(keep|give|make|help|plan|find|show|tell|fit|fix|look|check|search|suggest|try|clear|free|swap|switch|shorten|extend|lengthen|cut|remove|delete|stop|go|going|take|visit|drive|invite|ask|remind|sort|organize|organise|figure)\b/
/** Talk, not a thing to do: "sounds good", "no thanks", "much better". */
const CHAT = /\b(ok|okay|yes|yeah|yep|no|nope|not|thanks|thank|great|good|perfect|nice|cool|sure|fine|better|undo|save|approve|ahead|mind|nevermind|hello|right|correct|wrong|exactly|agreed|wait|hmm|again|more|less|too|very|really|just|only|test|testing)\b/
/** An amount of something, not its name: "an hour of guitar" wants a place found for it. */
const AMOUNT = /^(a|an)\b|\b(hour|hours|hr|hrs|minute|minutes|min|mins|half|while|bit|some)\b/
/** Words in a name that say which half of the day a bare hour is in. */
const nameLean = (title: string) => (/\b(dinner|supper|bedtime|bed|bath|evening|night|movie)\b/i.test(title) ? 'pm' as const : /\b(breakfast|morning|wake)\b/i.test(title) ? 'am' as const : undefined)

const PART_OF_DAY = /\b(?:today|tonight|this (?:morning|afternoon|evening))\b/gi
const together = (title: string) => /\b(family|everyone|everybody|all of us|the whole family|dinner|lunch|breakfast|brunch|supper)\b/i.test(title)

const tidy = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s,.\-–—:]+|[\s,.\-–—:!]+$/g, '').trim()
const titled = (s: string) => { const t = tidy(s); return t ? t[0].toUpperCase() + t.slice(1) : '' }

// ── Finding the thing they mean ────────────────────────────────────────────

/** One letter off in a long word is a slip of the finger: "reaeding". */
function near(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 2) return false
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = keep
    }
  }
  return row[b.length] <= (Math.max(a.length, b.length) >= 8 ? 2 : 1)
}

const SMALL = new Set(['the', 'a', 'an', 'my', 'our', 'with', 'for', 'to', 'at', 'and', 'of'])

interface Named { title: string; start?: Date | null }
/** The one thing these words name, or nothing when it could be two. `at`: it starts then, said in passing. */
function pick<T extends Named>(among: readonly T[], name: string, at?: number): T | null {
  const want = words(name).filter((w) => !SMALL.has(w))
  if (!want.length) return null
  const exact = among.filter((t) => norm(t.title) === norm(name))
  if (exact.length === 1) return exact[0]
  const fits = among.filter((t) => {
    const have = words(t.title)
    return want.every((w) => have.some((h) => near(w, h)))
  })
  if (fits.length === 1) return fits[0]
  if (fits.length > 1 && at !== undefined) {
    const then = fits.filter((t) => t.start && t.start.getHours() * 60 + t.start.getMinutes() === at)
    if (then.length === 1) return then[0]
  }
  return null
}

// ── Reading ────────────────────────────────────────────────────────────────

const key = (op: string, id: string) => `plain-${op}-${id}`
const startMin = (d: Date) => d.getHours() * 60 + d.getMinutes()
const timeOf = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
/** Something new that is still only on the draft, by name. */
function draftAdd(day: PlainDay, name: string): ChangeOp | null {
  const adds = day.ops.filter((o) => o.op === 'add' && o.date === day.ymd && !o.question)
  return pick(adds.map((o) => ({ title: o.title, op: o })), name)?.op ?? null
}

/** The draft with this row on it, in place of any earlier row about the same thing. */
function withOp(ops: readonly ChangeOp[], op: ChangeOp): ChangeOp[] {
  const same = (o: ChangeOp) => (op.eventId && o.eventId === op.eventId) || (op.routineId && o.routineId === op.routineId && o.date === op.date && o.op.startsWith('routine_'))
    || (op.taskId && o.taskId === op.taskId) || (op.op === 'add' && o.op === 'add' && norm(o.title) === norm(op.title) && o.date === op.date)
  return [...ops.filter((o) => !same(o)), op]
}

/** A new time for something already on the day or the draft. */
function moved(day: PlainDay, name: string, when: (near?: number) => number, length: number | null, from?: number): PlainRead | null {
  const add = draftAdd(day, name)
  if (add) {
    if (day.kidPlan && add.assignees?.length) return null
    const to = when(add.time ? timeOf(add.time) : undefined)
    if (to < 0 || to >= 24 * 60) return null
    const next: ChangeOp = { ...add, time: hhmm(to), ...(length ? { minutes: length } : {}) }
    return { ops: day.ops.map((o) => (o === add ? next : o)), say: `“${add.title}” is at ${said(to)} now.` }
  }
  const t = pick(day.things, name, from)
  if (!t || t.kid || t.allDay) return null
  const now = t.start ? startMin(t.start) : null
  const to = when(now ?? undefined)
  if (to < 0 || to >= 24 * 60 || (now === to && !length)) return null
  const at = { title: t.title, date: day.ymd, time: hhmm(to) }
  let op: ChangeOp
  if (t.kind === 'event') {
    if (!t.start || !t.end || !(t.end > t.start)) return null
    op = { key: key('event_move', t.id), op: 'event_move', ...at, ...(length ? { minutes: length } : {}), eventId: t.id, ...(t.calendarId ? { calendarId: t.calendarId } : {}), seen: t.start.toISOString(), seenEnd: t.end.toISOString() }
  } else if (t.kind === 'routine') {
    op = { key: key('routine_move', t.id), op: 'routine_move', ...at, routineId: t.id, toDate: day.ymd }
  } else {
    op = { key: key('place', t.id), op: 'place', ...at, ...(length ? { minutes: length } : {}), taskId: t.id, ...(t.seen ? { seen: t.seen } : {}) }
  }
  return { ops: withOp(day.ops, op), say: `“${t.title}” is at ${said(to)} now${now !== null && now !== to ? `, moved from ${said(now)}` : ''}.` }
}

/** Something that isn't happening today. */
function off(day: PlainDay, name: string): PlainRead | null {
  const add = draftAdd(day, name)
  if (add) return { ops: day.ops.filter((o) => o !== add), say: `Took “${add.title}” back off the day.` }
  const t = pick(day.things, name)
  // A to-do that isn't happening could be done, put off or dropped: Symphony asks.
  if (!t || t.kid || t.kind === 'task') return null
  const op: ChangeOp = t.kind === 'event'
    ? { key: key('event_cancel', t.id), op: 'event_cancel', title: t.title, eventId: t.id, ...(t.calendarId ? { calendarId: t.calendarId } : {}), ...(t.start && !t.allDay ? { seen: t.start.toISOString() } : {}) }
    : { key: key('routine_skip', t.id), op: 'routine_skip', title: t.title, routineId: t.id, date: day.ymd }
  return { ops: withOp(day.ops, op), say: t.kind === 'event' ? `“${t.title}” comes off your calendar when you keep this.` : `“${t.title}” is skipped today.` }
}

/** Something new. With no time it hangs over the day as a lantern. */
function added(day: PlainDay, name: string, at: number | null, length: number | null): PlainRead | null {
  const title = titled(name)
  if (!title || title.length > 80 || words(title).length > 9 || AMOUNT.test(norm(title))) return null
  // It is already here: a time for it is a move, and without one there is nothing to add.
  if (day.things.some((t) => norm(t.title) === norm(title)) || draftAdd(day, title)) return at === null ? null : moved(day, title, () => at, length)
  const all = together(title) && day.everyone.length > 1
  if (all && day.kidPlan) return null
  const op: ChangeOp = {
    key: key('add', norm(title).replace(/ /g, '-')), op: 'add', title, date: day.ymd,
    ...(at !== null ? { time: hhmm(at) } : {}), ...(at !== null && length ? { minutes: length } : {}),
    ...(all ? { assignees: day.everyone.map((p) => p.id), assigneeNames: day.everyone.map((p) => p.name), context: 'family' as const } : {}),
  }
  const when = at === null ? 'for any time today' : `at ${said(at)}${length ? `, until ${said(at + length)}` : ''}`
  return { ops: withOp(day.ops, op), say: `Added “${title}” ${when}${all ? ', for everyone' : ''}.` }
}

/**
 * Read one entry. Null: it isn't plain, and Symphony should hear it.
 */
export function readPlain(text: string, day: PlainDay): PlainRead | null {
  const raw = text.trim()
  // Two thoughts in one entry, or a question, is a conversation.
  const joined = raw.replace(/(\d|[ap]\.?m\.?)\s+[-–—]\s+(?=\d)/gi, '$1-')
  if (!raw || raw.length > 120 || /[?;:\n]/.test(raw.replace(/\d:\d{2}/g, '')) || /[.!,]\s+\S/.test(raw) || /\s[-–—]\s/.test(joined)) return null
  if (OTHER_DAY.test(raw)) return null
  // Someone in the household by name: who it is for, or how they are, is Symphony's to work out.
  const flat = ` ${norm(raw)} `
  if ([...day.everyone.map((p) => p.name), ...(day.names ?? [])].some((name) => { const n = norm(name.split(' ')[0]); return n.length > 1 && (flat.includes(` ${n} `) || flat.includes(` ${n}s `)) })) return null

  const lean = /\b(tonight|this evening|this afternoon)\b/i.test(raw) ? 'pm' as const : /\bthis morning\b/i.test(raw) ? 'am' as const : undefined
  const s = tidy(joined.replace(PART_OF_DAY, ' '))
  /** A time for something new: what the name says, then whether that hour has already gone by. */
  const fresh = (c: Clock, title: string) => {
    const hint = lean ?? nameLean(title)
    const past = !c.half && !hint && day.now && c.h >= 7 && c.h <= 11 && inHalf(c, 'am') < startMin(day.now)
    return minutesOf(c, hint ?? (past ? 'pm' : undefined))
  }

  // "Kite practice is not happening", "cancel the call", "skip reading"
  const gone = new RegExp(String.raw`^(.+?)\s+(?:at\s+${TIME}\s+)?(?:is|are|s)?\s*(?:not|nt|isnt|arent)\s+happening$`, 'i').exec(s.replace(/[’']/g, ''))
    ?? /^(.+?)\s+(?:is|are|got)\s+(?:cancelled|canceled|off)$/i.exec(s) ?? /^(?:cancel|skip)\s+(.+)$/i.exec(s)
  if (gone) return off(day, gone[1])

  // "move reading from 10am to 6pm", "push dinner to 7"
  const to = new RegExp(String.raw`^(?:move|push|shift|change|reschedule|bump|put)\s+(.+?)\s+(?:from\s+(${TIME})\s+)?(?:back\s+|up\s+)?to\s+(${TIME})(?:\s+for\s+(${LENGTH}))?$`, 'i').exec(s)
  if (to) {
    const then = clock(to[3]), from = to[2] ? clock(to[2]) : null
    return then ? moved(day, to[1], (near) => minutesOf(then, lean, near), to[4] ? lengthOf(to[4]) : null, from ? minutesOf(from, lean) : undefined) : null
  }

  // "push dinner back half an hour", "move reading up 30 minutes"
  const by = new RegExp(String.raw`^(?:move|push|shift|bump)\s+(.+?)\s+(back|later|up)\s+(?:by\s+)?(${LENGTH})$`, 'i').exec(s)
  if (by) {
    const length = lengthOf(by[3]), step = length ? (by[2].toLowerCase() === 'up' ? -length : length) : 0
    // Only from a time it already has.
    return step ? moved(day, by[1], (near) => (near === undefined ? -1 : near + step), null) : null
  }

  if (NOT_PLAIN.test(norm(s))) return null

  // "Family walk 8am-930am", "jog from 7 to 8", "Dinner 6pm", "Guitar at 3 for an hour", "add milk"
  const name = s.replace(/^add\s+/i, '')
  const span = new RegExp(String.raw`^(.+?)\s+(?:at\s+|from\s+)?(${TIME})\s*(?:-|–|—|to|until|till)\s*(${TIME})$`, 'i').exec(name)
  if (span) {
    const a = clock(span[2]), b = clock(span[3])
    if (!a || !b) return null
    const end = b.half || b.h > 12 ? minutesOf(b) : fresh(b, span[1])
    // "8-9:30am": the start takes the half that puts it before the end.
    let start = a.half || a.h > 12 || a.h === 0 ? minutesOf(a) : inHalf(a, end >= 12 * 60 ? 'pm' : 'am')
    if (!a.half && start >= end && start >= 12 * 60) start -= 12 * 60
    if (start >= end || SENTENCE.test(norm(span[1])) || ASKS.test(norm(span[1]))) return null
    return added(day, span[1], start, end - start)
  }
  const one = new RegExp(String.raw`^(.+?)\s+(?:at\s+)?(${TIME})(?:\s+for\s+(${LENGTH}))?$`, 'i').exec(name)
  // A bare number with no "at" is part of the name: "Chapter 4".
  if (one && (/\bat\s+\S+(?:\s+(?:a\.?m\.?|p\.?m\.?))?(?:\s+for\b.*)?$/i.test(name) || /(?:a\.?m\.?|p\.?m\.?|noon|:\d{2})(?:\s+for\b.*)?$/i.test(name))) {
    const then = clock(one[2])
    if (!then || SENTENCE.test(norm(one[1])) || ASKS.test(norm(one[1]))) return null
    return added(day, one[1], fresh(then, one[1]), one[3] ? lengthOf(one[3]) : null)
  }
  if (/\d/.test(name) || SENTENCE.test(norm(name)) || ASKS.test(norm(name))) return null
  // Only a name: two to four words ("Food shopping"), or asked for with "add".
  if (name === s && (words(name).length < 2 || words(name).length > 4 || CHAT.test(norm(name)))) return null
  return added(day, name, null, null)
}
