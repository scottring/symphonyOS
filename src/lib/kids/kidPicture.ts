// Where in the painted town each part of a kid's day happens (Scott,
// 2027-01-01: "we need the campus aesthetic"). Only a picture. When a part
// names two things ("Shower, then tidy my room"), the first one said wins.

import { PAINTED, CLOSE_UP, type TownMap } from '@/lib/town/places'
import { roomFor } from '@/lib/today/roomPicture'

const MINE = 'mine'
const WORDS: readonly (readonly [RegExp, string])[] = [
  [/\b(play (at|with)|go to \S+[’']s|\S+[’']s house|play ?dates?|friends?)\b/i, 'pals'],
  [/\b(shower|bath|teeth|wash)\b/i, 'ubath'],
  [/\b(breakfast|lunch|dinner|snack|eat|cook\w*|bake|dishes|table|kitchen)\b/i, 'kitchen'],
  [/\b(ball|outside|outdoors|yard|bikes?|scooter|snow|sled\w*)\b/i, 'yard'],
  [/\b(hike|park|playground|walk|zoo|museum|outing|arboretum)\b/i, 'out'],
  [/\b(build\w*|lego|craft\w*|draw\w*|paint\w*|make|project)\b/i, 'make'],
  [/\b(screens?|screen time|tv|movie|show|minecraft|roblox|video games?|tablet|ipad)\b/i, 'tv'],
  [/\b(read|reading|books?|story|library)\b/i, 'read'],
  [/\b(piano|guitar|music|practice)\b/i, 'music'],
  [/\b(math|homework|worksheet)\b/i, 'back'],
  [/\b(my room|bed|bedtime|pajamas|sleep|dressed|nap|lights out)\b/i, MINE],
  [/\b(quiet|games?|cards|puzzles?|tidy|clean\w*|home|rest|free time)\b/i, 'living'],
]

/** `own` is the kid's bedroom, from `kidBedroom`. */
export function partRoom(what: string, own: string): string {
  const hits = WORDS.flatMap(([re, room]) => { const at = what.search(re); return at < 0 ? [] : [{ at, room }] })
  const first = hits.sort((a, b) => a.at - b.at)[0]?.room
  return first === MINE ? own : first ?? roomFor({ title: what, type: 'task', context: 'family' })
}

const BEDROOMS = ['kroom', 'eroom'] as const
/** The bedroom this family named after the kid, else the next one along. */
export function kidBedroom(first: string, nth: number, town: TownMap): string {
  const home = town.buildings.find((b) => b.id === 'home')
  const named = first ? home?.rooms.find((r) => r.name.toLowerCase().split(/[^\p{L}]+/u).includes(first.toLowerCase())) : undefined
  return named?.id ?? BEDROOMS[Math.max(0, nth) % BEDROOMS.length]
}

const BOXES = new Map(PAINTED.flatMap((b) => b.rooms.map((r) => [r.id, { file: b.id, box: r.inside }] as const)))
/** What `.kd-pic` needs to fill a frame of any shape with one room: the
 *  painting, the room's centre, and how wide and tall it is, as fractions. */
export function roomFrame(room: string): { src: string; cx: number; cy: number; w: number; h: number } {
  const r = BOXES.get(room) ?? BOXES.get('living')!
  const [x, y, w, h] = r.box
  return { src: `/town/in-${r.file}.jpg`, cx: (x + w / 2) / CLOSE_UP.w, cy: (y + h / 2) / CLOSE_UP.h, w: w / CLOSE_UP.w, h: h / CLOSE_UP.h }
}
