// The town is a map of a mind: each building is a part of life, and its rooms
// are the things in it that need doing (`tasks.place`). Ten buildings are
// painted; what they are called, and which are on, is each household's choice
// (`TownChoices`). The same rooms as the app's TownPlaces.swift, which the
// test holds this to.
//
// Boxes are [x, y, width, height]: `outline` and `light` on the town's own
// picture (1200 × 800), `inside` on the building's close-up (760 wide, 3:2).

export type Box = readonly [number, number, number, number]
export interface TownRoom { id: string; name: string; light: Box; inside: Box }
export interface TownBuilding { id: string; name: string; outline: Box; rooms: readonly TownRoom[] }

export const CLOSE_UP = { w: 760, h: 760 / 1.5 } as const

/** The town as it comes, before anyone has changed it. */
export const PAINTED: readonly TownBuilding[] = [
  { id: 'station', name: 'Travel', outline: [33, 227, 353, 136], rooms: [
    { id: 'trains', name: 'Trains', light: [80, 268, 108, 93], inside: [111, 209, 218, 165] },
    { id: 'pass', name: 'Passports', light: [219, 302, 52, 26], inside: [383, 260, 99, 51] },
    { id: 'pack', name: 'Packing', light: [219, 331, 52, 27], inside: [383, 314, 99, 63] },
    { id: 'fly', name: 'Flights', light: [292, 303, 86, 47], inside: [529, 260, 184, 114] },
  ] },
  { id: 'friends', name: 'Friends and family', outline: [388, 208, 178, 152], rooms: [
    { id: 'pals', name: 'Friends', light: [402, 254, 78, 50], inside: [169, 180, 217, 97] },
    { id: 'fam', name: 'Family', light: [486, 254, 71, 50], inside: [396, 180, 221, 97] },
    { id: 'host', name: 'Get-togethers', light: [402, 310, 78, 46], inside: [169, 287, 217, 102] },
    { id: 'gifts', name: 'Gifts', light: [486, 310, 71, 46], inside: [396, 287, 221, 102] },
  ] },
  { id: 'school', name: 'School', outline: [588, 178, 258, 188], rooms: [
    { id: 'school', name: 'Classrooms', light: [634, 258, 167, 48], inside: [188, 236, 382, 84] },
    { id: 'soff', name: 'Front office', light: [634, 308, 84, 46], inside: [188, 324, 156, 88] },
    { id: 'club', name: 'Clubs', light: [720, 308, 82, 46], inside: [416, 324, 154, 88] },
  ] },
  { id: 'clinic', name: 'Health, exercise & nutrition', outline: [893, 368, 226, 126], rooms: [
    { id: 'appt', name: 'Appointments', light: [927, 396, 100, 47], inside: [128, 155, 260, 122] },
    { id: 'med', name: 'Medicine', light: [1029, 396, 80, 47], inside: [406, 155, 274, 122] },
    { id: 'ex', name: 'Exercise', light: [927, 446, 100, 44], inside: [128, 290, 260, 126] },
    { id: 'sleep', name: 'Sleep', light: [1029, 446, 80, 44], inside: [406, 290, 274, 126] },
  ] },
  { id: 'bank', name: 'Administrative', outline: [912, 222, 240, 150], rooms: [
    { id: 'bills', name: 'Bills', light: [942, 268, 76, 46], inside: [203, 181, 167, 106] },
    { id: 'tax', name: 'Taxes', light: [1020, 268, 74, 46], inside: [390, 181, 170, 106] },
    { id: 'law', name: 'Legal', light: [942, 317, 76, 42], inside: [203, 300, 167, 104] },
    { id: 'ins', name: 'Insurance', light: [1020, 317, 74, 42], inside: [390, 300, 170, 104] },
  ] },
  { id: 'park', name: 'Outdoors', outline: [48, 376, 291, 122], rooms: [
    { id: 'out', name: 'Outings', light: [138, 397, 89, 100], inside: [260, 203, 211, 199] },
    { id: 'rink', name: 'Ice rink', light: [227, 397, 112, 100], inside: [471, 203, 266, 199] },
  ] },
  // Scott, 2026-12-31. Music moved here from Outdoors, keeping its id and tasks.
  { id: 'creative', name: 'Creative', outline: [707, 621, 177, 116], rooms: [
    { id: 'music', name: 'Music', light: [720, 644, 74, 41], inside: [164, 173, 212, 118] },
    { id: 'read', name: 'Reading', light: [797, 644, 74, 41], inside: [385, 173, 212, 118] },
    { id: 'write', name: 'Writing', light: [720, 688, 74, 43], inside: [164, 299, 212, 122] },
    { id: 'make', name: 'Making', light: [797, 688, 74, 43], inside: [385, 299, 212, 122] },
  ] },
  { id: 'home', name: 'Home', outline: [340, 404, 564, 236], rooms: [
    { id: 'bed', name: 'Bedroom', light: [425, 446, 76, 54], inside: [137, 132, 114, 76] },
    { id: 'ubath', name: 'Bathroom', light: [506, 446, 38, 54], inside: [254, 132, 62, 76] },
    { id: 'kroom', name: 'Second bedroom', light: [596, 446, 94, 54], inside: [388, 132, 126, 76] },
    { id: 'eroom', name: 'Third bedroom', light: [696, 446, 75, 54], inside: [526, 132, 112, 76] },
    { id: 'living', name: 'Living room', light: [425, 506, 115, 58], inside: [137, 220, 166, 88] },
    { id: 'kitchen', name: 'Kitchen', light: [587, 506, 103, 58], inside: [366, 220, 154, 88] },
    { id: 'back', name: 'Back room', light: [696, 506, 75, 58], inside: [530, 220, 108, 88] },
    { id: 'tv', name: 'TV room', light: [425, 572, 110, 55], inside: [137, 320, 156, 84] },
    { id: 'office', name: 'Office', light: [541, 572, 54, 55], inside: [299, 320, 98, 84] },
    { id: 'bbath', name: 'Basement bath', light: [627, 572, 52, 55], inside: [438, 320, 72, 84] },
    { id: 'shop', name: 'Workshop', light: [683, 572, 88, 55], inside: [514, 320, 124, 84] },
    { id: 'porch', name: 'Porch', light: [352, 480, 62, 96], inside: [44, 178, 78, 160] },
    { id: 'ioniq', name: 'Car', light: [342, 587, 79, 46], inside: [6, 350, 100, 56] },
    { id: 'prius', name: 'Second car', light: [423, 598, 58, 36], inside: [107, 358, 82, 50] },
    { id: 'yard', name: 'Yard', light: [780, 571, 122, 54], inside: [650, 320, 108, 84] },
  ] },
  { id: 'stacks', name: 'Work', outline: [952, 506, 196, 128], rooms: [
    { id: 'clients', name: 'Clients', light: [981, 530, 69, 50], inside: [218, 180, 167, 96] },
    { id: 'fin', name: 'Financial', light: [1054, 530, 69, 50], inside: [400, 180, 147, 96] },
    { id: 'blaw', name: 'Legal', light: [981, 584, 69, 43], inside: [218, 291, 167, 111] },
    { id: 'paper', name: 'Office', light: [1054, 584, 69, 43], inside: [400, 291, 147, 111] },
  ] },
  { id: 'shops', name: 'Shops and restaurants', outline: [30, 508, 304, 118], rooms: [
    { id: 'food', name: 'Groceries', light: [51, 556, 43, 58], inside: [51, 214, 102, 187] },
    { id: 'wear', name: 'Clothes', light: [99, 556, 42, 58], inside: [165, 214, 100, 187] },
    { id: 'supp', name: 'Supplies', light: [145, 556, 41, 58], inside: [275, 214, 100, 187] },
    { id: 'diy', name: 'Home improvement', light: [190, 556, 41, 58], inside: [386, 214, 99, 187] },
    { id: 'elec', name: 'Electronics', light: [236, 556, 41, 58], inside: [497, 214, 100, 187] },
    { id: 'eat', name: 'Restaurants', light: [281, 556, 42, 58], inside: [609, 214, 104, 187] },
  ] },
]

/** What somebody changed: only the differences from the town as it comes. */
export interface TownSpot { name?: string; off?: boolean; offWall?: boolean }
export interface TownChoices { buildings?: Record<string, TownSpot>; rooms?: Record<string, TownSpot> }

/** Health, money and work are never on the kitchen wall unless a family says so. */
const OFF_WALL = new Set(['clinic', 'bank', 'stacks'])
const spot = (v: unknown): TownSpot => (v && typeof v === 'object' ? v as TownSpot : {})
const named = (v: unknown, or: string) => (typeof v === 'string' && v.trim() ? v.trim() : or)

export interface TownMap {
  /** The buildings and rooms that are on, by the names they were given. */
  buildings: readonly TownBuilding[]
  offWall: ReadonlySet<string>
}

/** The town under one or more sets of choices, the later ones on top (the
 *  family's, then a person's own). */
export function townMap(...layers: (TownChoices | null | undefined)[]): TownMap {
  const over = (kind: 'buildings' | 'rooms', id: string) => Object.assign({}, ...layers.map((l) => spot(l?.[kind]?.[id]))) as TownSpot
  const on = PAINTED.filter((b) => over('buildings', b.id).off !== true)
  return {
    // A town with nothing in it is a mistake, never a choice.
    buildings: (on.length ? on : PAINTED).map((b) => ({
      ...b, name: named(over('buildings', b.id).name, b.name),
      rooms: b.rooms.filter((r) => over('rooms', r.id).off !== true).map((r) => ({ ...r, name: named(over('rooms', r.id).name, r.name) })),
    })),
    offWall: new Set(PAINTED.filter((b) => {
      const said = over('buildings', b.id)
      // Renamed and nobody has said: it could be anything now, so it stays off.
      return said.offWall ?? (OFF_WALL.has(b.id) || (b.id !== 'home' && named(said.name, b.name) !== b.name))
    }).map((b) => b.id)),
  }
}

let town = townMap()
let rooms = index(town)
const watching = new Set<() => void>()
function index(m: TownMap) {
  const byPlace = new Map<string, { building: TownBuilding; room: Pick<TownRoom, 'id' | 'name'> }>()
  for (const building of m.buildings) {
    // Campus also accepts a whole building. Respect its wall exclusions even
    // without a room. Never resurrect a disabled room sharing a building ID.
    if (!PAINTED.some(b => b.rooms.some(r => r.id === building.id))) {
      byPlace.set(building.id, { building, room: { id: building.id, name: building.name } })
    }
    for (const room of building.rooms) byPlace.set(room.id, { building, room })
  }
  return byPlace
}

/** The map everything below reads, as `useTown` draws it. */
export function setTown(next: TownMap) {
  if (JSON.stringify([next.buildings, [...next.offWall]]) === JSON.stringify([town.buildings, [...town.offWall]])) return
  town = next
  rooms = index(next)
  watching.forEach((f) => f())
}
export const currentTown = () => town
export const watchTown = (f: () => void) => { watching.add(f); return () => { watching.delete(f) } }

/** Null for a room that's off, so what hung there has no place until it's given one. */
export const whereIs = (place: string | null | undefined) => (place ? rooms.get(place) ?? null : null)

/** "Kitchen", or "Administrative, Bills" away from home. */
export function placeLabel(place: string | null | undefined): string | null {
  const w = whereIs(place)
  if (!w) return null
  if (w.building.id === 'home' || w.room.name === w.building.name) return w.room.name
  return `${w.building.name}, ${w.room.name}`
}

/** A box as CSS, measured against the picture (or the part of it) it sits on. */
export const boxStyle = ([x, y, w, h]: Box, on: Box) => ({
  left: `${((x - on[0]) / on[2]) * 100}%`, top: `${((y - on[1]) / on[3]) * 100}%`, width: `${(w / on[2]) * 100}%`, height: `${(h / on[3]) * 100}%`,
})
