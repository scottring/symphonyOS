// The painted town: eight buildings, and the rooms a thing to do can hang in
// (`tasks.place`). The same rooms as the app's TownPlaces.swift, which the
// test holds this to.
//
// Boxes are [x, y, width, height]: `outline` and `light` on the town's own
// picture (1200 × 800), `inside` on the building's close-up (760 wide, 3:2).

export type Box = readonly [number, number, number, number]
export interface TownRoom { id: string; name: string; light: Box; inside: Box }
export interface TownBuilding { id: string; name: string; outline: Box; rooms: readonly TownRoom[] }

export const CLOSE_UP = { w: 760, h: 760 / 1.5 } as const

export const TOWN: readonly TownBuilding[] = [
  { id: 'station', name: 'Travel', outline: [38, 218, 478, 146], rooms: [
    { id: 'trains', name: 'Trains', light: [103, 240, 145, 120], inside: [111, 209, 218, 165] },
    { id: 'pass', name: 'Passports', light: [288, 276, 76, 42], inside: [383, 260, 99, 51] },
    { id: 'pack', name: 'Packing', light: [288, 320, 76, 38], inside: [383, 314, 99, 63] },
    { id: 'fly', name: 'Flights', light: [386, 286, 110, 58], inside: [529, 260, 184, 114] },
  ] },
  { id: 'school', name: 'School', outline: [550, 178, 258, 188], rooms: [
    { id: 'school', name: 'Classrooms', light: [596, 258, 167, 48], inside: [188, 236, 382, 84] },
    { id: 'soff', name: 'Front office', light: [596, 308, 84, 46], inside: [188, 324, 156, 88] },
    { id: 'club', name: 'Clubs', light: [682, 308, 82, 46], inside: [416, 324, 154, 88] },
  ] },
  { id: 'clinic', name: 'Clinic', outline: [893, 368, 226, 126], rooms: [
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
  { id: 'park', name: 'Friends and outdoors', outline: [495, 362, 352, 120], rooms: [
    { id: 'music', name: 'Music', light: [500, 364, 90, 94], inside: [61, 171, 167, 209] },
    { id: 'pals', name: 'Friends', light: [608, 378, 108, 68], inside: [260, 203, 215, 158] },
    { id: 'out', name: 'Outdoors', light: [686, 428, 160, 52], inside: [443, 298, 294, 104] },
  ] },
  { id: 'home', name: 'Home', outline: [4, 402, 586, 240], rooms: [
    { id: 'bed', name: 'Bedroom', light: [120, 455, 78, 54], inside: [137, 132, 114, 76] },
    { id: 'ubath', name: 'Bathroom', light: [200, 455, 38, 54], inside: [254, 132, 62, 76] },
    { id: 'kroom', name: 'Kaleb’s room', light: [293, 455, 87, 54], inside: [388, 132, 126, 76] },
    { id: 'eroom', name: 'Ella’s room', light: [383, 455, 79, 54], inside: [526, 132, 112, 76] },
    { id: 'living', name: 'Living room', light: [120, 515, 112, 60], inside: [137, 220, 166, 88] },
    { id: 'kitchen', name: 'Kitchen', light: [277, 515, 100, 60], inside: [366, 220, 154, 88] },
    { id: 'back', name: 'Back room', light: [380, 515, 82, 60], inside: [530, 220, 108, 88] },
    { id: 'tv', name: 'TV room', light: [120, 581, 111, 54], inside: [137, 320, 156, 84] },
    { id: 'office', name: 'Office', light: [234, 581, 52, 54], inside: [299, 320, 98, 84] },
    { id: 'bbath', name: 'Basement bath', light: [318, 581, 55, 54], inside: [438, 320, 72, 84] },
    { id: 'shop', name: 'Workshop', light: [375, 581, 88, 54], inside: [514, 320, 124, 84] },
    { id: 'porch', name: 'Porch', light: [50, 488, 60, 108], inside: [44, 178, 78, 160] },
    { id: 'ioniq', name: 'IONIQ 5', light: [8, 594, 84, 48], inside: [6, 350, 100, 56] },
    { id: 'prius', name: 'Prius', light: [92, 604, 60, 36], inside: [107, 358, 82, 50] },
    { id: 'yard', name: 'Yard', light: [470, 580, 114, 56], inside: [650, 320, 108, 84] },
  ] },
  { id: 'stacks', name: 'Work', outline: [565, 474, 175, 152], rooms: [
    { id: 'clients', name: 'Clients', light: [590, 516, 62, 38], inside: [218, 180, 167, 96] },
    { id: 'fin', name: 'Financial', light: [654, 516, 60, 38], inside: [400, 180, 147, 96] },
    { id: 'blaw', name: 'Legal', light: [590, 556, 62, 47], inside: [218, 291, 167, 111] },
    { id: 'paper', name: 'Office', light: [654, 556, 60, 47], inside: [400, 291, 147, 111] },
  ] },
  { id: 'shops', name: 'Shops', outline: [765, 505, 378, 124], rooms: [
    { id: 'food', name: 'Food', light: [800, 550, 56, 68], inside: [48, 214, 122, 188] },
    { id: 'wear', name: 'Clothes', light: [864, 550, 56, 68], inside: [186, 214, 124, 188] },
    { id: 'supp', name: 'Supplies', light: [927, 550, 58, 68], inside: [324, 214, 118, 188] },
    { id: 'diy', name: 'Home improvement', light: [991, 550, 62, 68], inside: [458, 214, 118, 188] },
    { id: 'elec', name: 'Electronics', light: [1057, 550, 62, 68], inside: [592, 214, 120, 188] },
  ] },
]

const at = new Map(TOWN.flatMap((b) => b.rooms.map((r) => [r.id, { building: b, room: r }] as const)))

/** Each client had a room once; what still hangs there is in Clients. */
const MOVED: Record<string, string> = { sappi: 'clients', upm: 'clients', visy: 'clients' }

export const whereIs = (place: string | null | undefined) => (place ? at.get(MOVED[place] ?? place) ?? null : null)

/** "Kitchen", or "Administrative, Bills" away from home. */
export function placeLabel(place: string | null | undefined): string | null {
  const w = whereIs(place)
  return w && (w.building.id === 'home' ? w.room.name : `${w.building.name}, ${w.room.name}`)
}

/** A box as CSS, measured against the picture (or the part of it) it sits on. */
export const boxStyle = ([x, y, w, h]: Box, on: Box) => ({
  left: `${((x - on[0]) / on[2]) * 100}%`, top: `${((y - on[1]) / on[3]) * 100}%`, width: `${(w / on[2]) * 100}%`, height: `${(h / on[3]) * 100}%`,
})
