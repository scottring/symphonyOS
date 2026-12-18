// Which room of the town a new task hangs in, from its words alone. Used when
// something is added without the assistant's conversation, such as by Siri:
// one small, cheap question, answered with a room id or nothing.
import { namedPlaces, type TownMapRow } from './townPlaces.ts'

export const PLACE_MODEL = 'claude-haiku-4-5'

/** The question for one task, over this person's own rooms (renamed, or switched off, as they chose). */
export function placeQuestion(title: string, rows: TownMapRow[]): { places: Record<string, string>; body: Record<string, unknown> } {
  const places = namedPlaces(rows)
  const list = Object.entries(places).map(([id, name]) => `${id}: ${name}`).join('\n')
  const system = `A town is a map of a person's life: each building is a part of it, each room something in it. Pick the one room a to-do belongs in.
Rooms (id: building: room):
${list}
Groceries to buy are food; a meal out, a table to book or a place to try is eat. Presents are gifts. Things to buy go to the shop that sells them, not the room that needs them.
A trip, vacation, hotel or visit out of town is travel: fly (flights and planning trips), trains, or pack (packing and hotels), even when family or friends go along.
Relatives, birthdays and calls to family are fam; parties, playdates and having people over are host.
Doctors, dentists and therapists are appt. The family's own lawyer, will or contract is law; the business's is blaw. Clients and prospects are clients.
Answer with the room id (or none if no room is clearly right), a space, then who sees it: personal (just this person), family (the household: the word family, the kids, the home, a family trip or outing) or work. When unsure, personal. Presents are always personal.`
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
