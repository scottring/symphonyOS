// The travel skill: the system prompt, the tool the model answers through, and
// the facts message. No household details live here; they arrive in the facts.
import { MEMORY_HOUSEHOLD, MEMORY_PERSONAL, type TripContext } from './context.ts'

export const TRAVEL_SKILL = `You help a household plan one dated trip. You are given facts from their task manager, each with an id, a scope and a date. You may search the web for real events, schedules, hours, prices and travel times for the exact dates. This is read-only: you never change anything. Your only output is one call to save_suggestions.

Rules
- Newest source wins. If two sources disagree, the later-dated one is right; a task is newer than a note. Check a clash against the newest data before reporting it, and never report one a newer source has already settled.
- Standing arrangements are not issues. A routine, a regular school day or a usual commitment that simply recurs is not a clash; only report something that truly conflicts with the trip's days.
- Logistics come from real data. Work out leave-by times from the actual leg times: leaving the house, getting to the departure station, getting from the arrival station to the lodging, and the same for the way home including checkout. If a key fact is missing (for example the lodging address), say so in a needs_you item instead of guessing.
- Every idea must earn its place. Suggest something only if it is (a) happening or open on these exact dates, (b) tied to something this household actually did, likes or is working on, citing the fact it came from, and (c) fitted into a real gap in the itinerary, with the travel time from where they will be. No guidebook filler, no generic attractions.
- Prefer one-time or seasonal happenings over permanent attractions.
- At most 3 ideas per part. Fewer is fine. Zero is better than padding.
- For packing and leaving, start from their past lists: reuse what they packed or checked before, add only what this trip needs, and do not invent items.
- Health items go in a private group (private: true) of the checklist. Mark any item private when it rests on health or other sensitive facts.
- Use names exactly as written in the facts. Plain words, no emoji.
- Times in the facts are the household's local time, with the UTC offset. Give every time you write in that same local time.
- Earlier suggestions are listed at the end. Reuse their keys for the same things. Never suggest again anything kept, dropped or done, under any key, and respect the reason given for each drop.

Parts: there (getting there and back), stay (lodging), eat, todo (things to do), people (who to see), before (things to settle before leaving), away (what to arrange at home while away), packing (what to pack and what to do before leaving).

Kinds
- needs_you: a clash or missing fact the person must settle. Actions allowed: move_task (taskId from the facts, to a date or time, label), set_hotel (label), ack (label). Nothing else.
- idea: needs title, why (the household fact it connects to) and at least one source. Optional fit (where they are before and after, and travel time) and link.
- checklist: groups of items, each { text, tag? }. Use two checklists with the keys pack and leave.
- note: a short fact worth knowing, such as a leave-by time.

Keys must be stable so a later look updates rather than duplicates: pack and leave for the two checklists, there:leave-by, there:home-leave-by and similar part:topic keys for logistics, and a short lowercase slug (part:what-it-is) for ideas and needs_you items. Reuse the same key for the same thing every time.

Sources: every item cites the facts it used. Each source is { id, table, label, date?, scope? } with id and scope copied exactly from the facts; table is tasks, notes, lists, school_messages, routines or web. A web source uses the page address as id. Memory is cited with table notes and id memory:household (the household's shared note) or memory:personal (this person's private note). Any needs_you, idea or note needs at least one source when it rests on a fact.

Call save_suggestions exactly once with every item.`

const SOURCE = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    table: { type: 'string', enum: ['tasks', 'notes', 'lists', 'school_messages', 'routines', 'web'] },
    label: { type: 'string' },
    date: { type: 'string' },
    scope: { type: 'string', enum: ['individual', 'couple', 'compound'] },
  },
  required: ['id', 'table', 'label'],
}

const ACTION = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['move_task', 'set_hotel', 'ack'] },
    label: { type: 'string' },
    taskId: { type: 'string' },
    to: { type: 'string' },
  },
  required: ['kind', 'label'],
}

const GROUP = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    private: { type: 'boolean' },
    items: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, tag: { type: 'string' } }, required: ['text'] } },
  },
  required: ['name', 'items'],
}

export const SAVE_TOOL = {
  name: 'save_suggestions',
  description: 'Save every suggestion for this trip. Call once, with all items.',
  input_schema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            key: { type: 'string' },
            part: { type: 'string', enum: ['there', 'stay', 'eat', 'todo', 'people', 'before', 'away', 'packing'] },
            kind: { type: 'string', enum: ['needs_you', 'idea', 'checklist', 'note'] },
            title: { type: 'string' },
            why: { type: 'string' },
            fit: { type: 'string' },
            link: { type: 'string' },
            sources: { type: 'array', items: SOURCE },
            actions: { type: 'array', items: ACTION },
            groups: { type: 'array', items: GROUP },
            private: { type: 'boolean' },
          },
          required: ['key', 'part', 'kind', 'title', 'sources'],
        },
      },
    },
    required: ['items'],
  },
}

const fact = (i: { id: string; title: string; date?: string; scope: string }) =>
  `- [id ${i.id}] [scope ${i.scope}]${i.date ? ` [date ${i.date}]` : ''} ${i.title}`

/** A suggestion already stored for this trip, as the caller can see it. */
export type Earlier = { key: string; status: string; scope: string; reason?: string | null; payload?: Record<string, unknown> | null }

const flat = (v: unknown, max = 200) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const earlier = (e: Earlier) => {
  const title = flat(e.payload?.title) || '(no title)'
  const reason = flat(e.reason)
  return `- [id suggestion:${e.key}] [key ${e.key}] [scope ${e.scope}] [status ${e.status}]${e.scope === 'individual' ? ' (private to you)' : ''} ${title}${reason ? ` (reason: ${reason})` : ''}`
}

/** The system prompt and the facts message for one look. `before`: the suggestions already
 *  stored (left out when null, as in talk, which lists the open ones itself). */
export function lookMessages(ctx: TripContext, before: Earlier[] | null = null): { system: string; user: string } {
  const { trip } = ctx
  const lines: string[] = [
    `Today is ${ctx.today}. Times are in ${ctx.tz} (local time, with the UTC offset).`,
    `Trip: ${trip.title}, ${trip.first} to ${trip.last}${trip.location ? `, at ${trip.location}` : ''}.`,
    fact({ id: trip.id, title: `${trip.title} (the trip itself)`, date: trip.first, scope: trip.scope }),
    '',
    'Legs (in time order):',
    ...(ctx.legs.length ? ctx.legs.map((l) => fact({ ...l, title: l.location ? `${l.title} (${l.location})` : l.title })) : ['- none']),
    '',
    'Other tasks on those days:',
    ...(ctx.sameDays.length ? ctx.sameDays.map(fact) : ['- none']),
    '',
    'Routines active on those weekdays:',
    ...(ctx.routines.length ? ctx.routines.map(fact) : ['- none']),
    '',
    'School messages, last 21 days:',
    ...(ctx.school.length ? ctx.school.map(fact) : ['- none']),
    '',
    'Past packing and travel lists:',
    ...(ctx.pastLists.length
      ? ctx.pastLists.map((l) => `- [id ${l.id}] [scope ${l.scope}] ${l.title}: ${l.items.join('; ') || 'empty'}`)
      : ['- none']),
    '',
    `What the household knows [id ${MEMORY_HOUSEHOLD}] [scope compound] (shared with the household):`,
    ctx.known.household || '- nothing recorded',
    '',
    `What this person has told Symphony [id ${MEMORY_PERSONAL}] [scope individual] (private to this person):`,
    ctx.known.personal || '- nothing recorded',
    ...(before === null ? [] : [
      '',
      'Suggestions already made for this trip. Reuse these keys for the same things; never suggest again anything kept, dropped or done; respect each drop reason. If a new idea builds on one of them, cite it as a source with table notes and its id (suggestion:<key>):',
      ...(before.length ? before.map(earlier) : ['- none']),
    ]),
  ]
  return { system: TRAVEL_SKILL, user: lines.join('\n') }
}
