// The town is a map of a person's or a family's mind: buildings are the parts of
// their life, rooms the things in each. These are its rooms by id (tasks.place)
// as they come; `town_maps` holds what somebody renamed. The apps hold the
// same list with its pictures: src/lib/town/places.ts and TownPlaces.swift.
// register.test.ts keeps the three in step.
export const TOWN_PLACES: Record<string, string> = {
  trains: 'Travel: Trains',
  pass: 'Travel: Passports',
  pack: 'Travel: Packing',
  fly: 'Travel: Flights',
  pals: 'Friends and family: Friends',
  fam: 'Friends and family: Family',
  host: 'Friends and family: Get-togethers',
  gifts: 'Friends and family: Gifts',
  school: 'School: Classrooms',
  soff: 'School: Front office',
  club: 'School: Clubs',
  appt: 'Health, exercise & nutrition: Appointments',
  med: 'Health, exercise & nutrition: Medicine',
  ex: 'Health, exercise & nutrition: Exercise',
  sleep: 'Health, exercise & nutrition: Sleep',
  bills: 'Administrative: Bills',
  tax: 'Administrative: Taxes',
  law: 'Administrative: Legal',
  ins: 'Administrative: Insurance',
  out: 'Outdoors: Outings',
  rink: 'Outdoors: Ice rink',
  music: 'Creative: Music',
  read: 'Creative: Reading',
  write: 'Creative: Writing',
  make: 'Creative: Making',
  bed: 'Home: Bedroom',
  ubath: 'Home: Bathroom',
  kroom: 'Home: Second bedroom',
  eroom: 'Home: Third bedroom',
  living: 'Home: Living room',
  kitchen: 'Home: Kitchen',
  back: 'Home: Back room',
  tv: 'Home: TV room',
  office: 'Home: Office',
  bbath: 'Home: Basement bath',
  shop: 'Home: Workshop',
  porch: 'Home: Porch',
  ioniq: 'Home: Car',
  prius: 'Home: Second car',
  yard: 'Home: Yard',
  clients: 'Work: Clients',
  fin: 'Work: Financial',
  blaw: 'Work: Legal',
  paper: 'Work: Office',
  food: 'Shops and restaurants: Groceries',
  wear: 'Shops and restaurants: Clothes',
  supp: 'Shops and restaurants: Supplies',
  diy: 'Shops and restaurants: Home improvement',
  elec: 'Shops and restaurants: Electronics',
  eat: 'Shops and restaurants: Restaurants',
}

export const PLACE_IDS = Object.keys(TOWN_PLACES) as [string, ...string[]]

/** "kitchen (Home: Kitchen), …", for a tool's description. */
export const PLACES_LINE = Object.entries(TOWN_PLACES).map(([id, name]) => `${id} (${name})`).join(', ')

interface Spot { name?: string; off?: boolean }
export interface TownMapRow { household_id: string | null; choices: { buildings?: Record<string, Spot>; rooms?: Record<string, Spot> } | null }

/** A room's building, by the ids the apps use. */
const BUILDING_IDS: Record<string, string> = {
  Travel: 'station', School: 'school', Clinic: 'clinic', 'Health, exercise & nutrition': 'clinic', Health: 'clinic', Administrative: 'bank', 'Friends and family': 'friends', Outdoors: 'park', Creative: 'creative', Home: 'home', Work: 'stacks', 'Shops and restaurants': 'shops',
}
export const BUILDING_OF = (line: string) => BUILDING_IDS[line.split(':')[0]]

/** The rooms that are on, by this person's names: the family's choices, then their own on top. */
export function namedPlaces(rows: TownMapRow[]): Record<string, string> {
  const layers = [...rows].sort((a, b) => Number(!a.household_id) - Number(!b.household_id)).map((r) => r.choices)
  const over = (kind: 'buildings' | 'rooms', id: string): Spot => Object.assign({}, ...layers.map((l) => l?.[kind]?.[id]))
  const said = (name: unknown, or: string) => (typeof name === 'string' && name.trim() ? name.trim().slice(0, 40) : or)
  const out: Record<string, string> = {}
  for (const [id, line] of Object.entries(TOWN_PLACES)) {
    const [building, room] = line.split(': ')
    const b = over('buildings', BUILDING_OF(line)), r = over('rooms', id)
    if (b.off === true || r.off === true) continue
    out[id] = `${said(b.name, building)}: ${said(r.name, room)}`
  }
  return out
}

/** What's different on this person's map, for the assistant; '' when it's the town as it comes. */
export function mapLine(rows: TownMapRow[]): string {
  const mine = namedPlaces(rows)
  const renamed = Object.entries(mine).filter(([id, name]) => TOWN_PLACES[id] !== name).map(([id, name]) => `${id} = ${name}`)
  const off = PLACE_IDS.filter((id) => !(id in mine))
  if (!renamed.length && !off.length) return ''
  return `\n(Their town is a map of their own mind, and they have changed it.${renamed.length ? ` Their names, which replace the usual ones: ${renamed.join('; ')}.` : ''}${off.length ? ` Not on their map, never use: ${off.join(', ')}.` : ''})`
}
