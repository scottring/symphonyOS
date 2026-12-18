// Which room of the town a new task hangs in, from its words alone. Used when
// something is added without the assistant's conversation, such as by Siri:
// one small, cheap question, answered with a room id or nothing.
import { namedPlaces, type TownMapRow } from './townPlaces.ts'

export const PLACE_MODEL = 'claude-haiku-4-5'

/** One of this person's own earlier things, as they filed it. */
export interface Past { title: string; place: string | null; context: string | null }
/** What the guess learns from: how they filed things before, and what they told Symphony. */
export interface Learned { history?: Past[]; known?: string }

const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'into', 'about', 'our', 'his', 'her', 'their', 'this', 'that', 'get', 'set', 'out'])
const words = (t: string) => new Set(t.toLowerCase().split(/[^a-z0-9']+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/'s$|s$/, '')))
const SHARING = ['personal', 'family', 'work']

/** The earlier things most like this one (shared words, newest first among equals), then a few
 *  recent ones for the general habit. Only rooms on their map; nothing without a room or a sharing. */
export function similarPast(title: string, history: Past[], places: Record<string, string>, like = 20, recent = 8): string[] {
  const mine = words(title)
  const roomOf = (p: Past) => (p.place && Object.hasOwn(places, p.place) ? p.place : null)
  const usable = history.filter((p) => p.title?.trim() && (roomOf(p) || SHARING.includes(p.context ?? '')))
  const scored = usable.map((p, i) => ({ p, i, n: [...words(p.title)].filter((w) => mine.has(w)).length }))
  const close = scored.filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, like)
  const taken = new Set(close.map((x) => x.i))
  const lately = scored.filter((x) => !taken.has(x.i) && roomOf(x.p)).slice(0, recent)
  return [...close, ...lately].map(({ p }) =>
    `"${p.title.trim().slice(0, 120)}" -> ${roomOf(p) ?? 'none'}${SHARING.includes(p.context ?? '') ? ` ${p.context}` : ''}`)
}

/** The question for one task, over this person's own rooms (renamed, or switched off, as they chose). */
export function placeQuestion(title: string, rows: TownMapRow[], learned: Learned = {}): { places: Record<string, string>; body: Record<string, unknown> } {
  const places = namedPlaces(rows)
  const past = similarPast(title, learned.history ?? [], places)
  const known = learned.known?.trim()
  const told = known ? `What this person has told Symphony (follow it):\n${known}\n` : ''
  const habit = past.length ? `How this person filed things like it before (follow their habit when a new one is like these):\n${past.join('\n')}\n` : ''
  const list = Object.entries(places).map(([id, name]) => `${id}: ${name}`).join('\n')
  const system = `A town is a map of a person's life: each building is a part of it, each room something in it. Pick the one room a to-do belongs in.
Rooms (id: building: room):
${list}
Groceries to buy are food; a meal out, a table to book or a place to try is eat. Presents are gifts. Things to buy go to the shop that sells them, not the room that needs them.
A trip, vacation, hotel or visit out of town is travel: fly (flights and planning trips), trains, or pack (packing and hotels), even when family or friends go along.
Relatives, birthdays and calls to family are fam; parties, playdates and having people over are host.
Doctors, dentists and therapists are appt. The family's own lawyer, will or contract is law; the business's is blaw. Clients and prospects are clients.
${told}${habit}Answer with the room id (or none if no room is clearly right), a space, then who sees it: personal (just this person), family (the household: the word family, the kids, the home, a family trip or outing) or work. When unsure, personal. Presents are always personal.`
  return { places, body: { model: PLACE_MODEL, max_tokens: 12, system, messages: [{ role: 'user', content: title.slice(0, 300) }] } }
}

/** The room id in the model's reply, if it is one of this person's rooms. */
export function placeFromReply(reply: unknown, places: Record<string, string>): string | null {
  const content = (reply as { content?: { type?: string; text?: string }[] } | null)?.content
  const text = Array.isArray(content) ? content.filter((c) => c?.type === 'text').map((c) => c.text ?? '').join(' ') : ''
  const word = text.trim().toLowerCase().match(/^[a-z]+/)?.[0]
  return word && Object.hasOwn(places, word) ? word : null
}

export type Sharing = 'personal' | 'family' | 'work'

/** Who sees it, the second word of the reply. Presents stay personal, so the kids never see them. */
export function sharingFromReply(reply: unknown, place: string | null): Sharing | null {
  const content = (reply as { content?: { type?: string; text?: string }[] } | null)?.content
  const text = Array.isArray(content) ? content.filter((c) => c?.type === 'text').map((c) => c.text ?? '').join(' ') : ''
  const word = text.trim().toLowerCase().split(/\s+/)[1]?.match(/^[a-z]+/)?.[0]
  if (place === 'gifts') return 'personal'
  return word === 'personal' || word === 'family' || word === 'work' ? word : null
}
