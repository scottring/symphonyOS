// src/lib/today/roomPicture.ts
//
// Which room of the town a thing on the day is pictured in. The person's own
// filing (tasks.place) wins; otherwise the words, then the space it is in.
// Only a picture: nothing is filed by it.

import { CLOSE_UP, PAINTED } from '@/lib/town/places'
import type { TimelineItem } from '@/types/timeline'

/** Words that name a room, most particular first. */
const WORDS: readonly (readonly [RegExp, string])[] = [
  [/\b(skat\w*|ice rink|hockey)\b/i, 'rink'],
  [/\b(boxing|gym|workout|work out|strength|exercis\w*|run|yoga|swim\w*|physical therapy|pt)\b/i, 'ex'],
  [/\b(dentist|doctor|dr\.?|appointment|check-?up|clinic|therap\w*|physical|hospital|vet)\b/i, 'appt'],
  [/\b(medicine|meds|prescription|pharmacy|refill)\b/i, 'med'],
  [/\b(guitar|piano|keyboard|music|song\w*|sing\w*|band|rehears\w*|practice)\b/i, 'music'],
  [/\b(read|reading|book|books|library)\b/i, 'read'],
  [/\b(write|writing|draft|essay|journal)\b/i, 'write'],
  [/\b(flight|fly|airport)\b/i, 'fly'],
  [/\b(train|amtrak|station)\b/i, 'trains'],
  [/\b(pack|packing|suitcase)\b/i, 'pack'],
  [/\b(pick ?up|pickup|drop ?off|school|teacher|class|homework|ffg|camp)\b/i, 'school'],
  [/\b(grocer\w*|supermarket)\b/i, 'food'],
  [/\b(restaurant|dinner out|lunch out|brunch|reservation)\b/i, 'eat'],
  [/\b(dinner|lunch|breakfast|cook\w*|soup|bake|meal|dishes|dishwasher|set the table|clear the table|kitchen)\b/i, 'kitchen'],
  [/\b(tax|taxes|accountant)\b/i, 'tax'],
  [/\b(lawyer|legal|attorney|contract)\b/i, 'law'],
  [/\b(insurance)\b/i, 'ins'],
  [/\b(bill|bills|pay|invoice)\b/i, 'bills'],
  [/\b(bath|bathroom|shower)\b/i, 'ubath'],
  [/\b(living room|tidy|clean\w*)\b/i, 'living'],
  [/\b(bed|bedtime|bedroom\w*|nap)\b/i, 'bed'],
  [/\b(car|prius|ioniq|charge)\b/i, 'ioniq'],
  [/\b(walk|hike|park|beach|zoo|playground)\b/i, 'out'],
  [/\b(party|birthday|friends?|visit|grampappa|grandma|grandpa|playdate)\b/i, 'pals'],
  [/\b(shop|shopping|store|buy)\b/i, 'supp'],
  [/\b(call|zoom|teams|meeting|email|report|client)\b/i, 'paper'],
]

const ROOMS = new Map(PAINTED.flatMap((b) => b.rooms.map((r) => [r.id, { file: b.id, box: r.inside }] as const)))

export function roomFor(item: Pick<TimelineItem, 'title' | 'context' | 'type'> & { originalTask?: { place?: string | null } }): string {
  const filed = item.originalTask?.place
  if (filed && ROOMS.has(filed)) return filed
  const hit = WORDS.find(([re, room]) => re.test(item.title) && ROOMS.has(room))
  if (hit) return hit[1]
  if (item.context === 'work') return 'paper'
  if (item.context === 'personal') return 'office'
  return item.type === 'event' ? 'host' : 'living'
}

/** The crop: the picture's file, its centre and its width, as fractions. */
export function roomCrop(room: string): { src: string; cx: number; cy: number; w: number } {
  const r = ROOMS.get(room) ?? ROOMS.get('living')!
  const [x, y, w, h] = r.box
  return { src: `/town/in-${r.file}.jpg`, cx: (x + w / 2) / CLOSE_UP.w, cy: (y + h / 2) / CLOSE_UP.h, w: Math.max(w / CLOSE_UP.w, 0.2) }
}
