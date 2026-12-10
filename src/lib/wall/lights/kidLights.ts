// Kids' room lights on their tablets (Scott, 2026-12-10).
//
// A kid's tablet never talks to Home Assistant. It asks Symphony to change
// one of its own lights; the kitchen wall, the only place Home Assistant
// answers (src/lib/wall/lights/homeAssistant.ts), carries the ask out and
// reports what the lights are doing. The server checks every ask
// (migration 20261210190000_kid_room_lights).
//
// PURE helpers: the colours a kid can pick, what the wall reports, what an
// ask turns into for Home Assistant, and when the wall has gone quiet.

import type { HaState } from './homeAssistant'

export const LIGHT_COLORS = ['warm', 'daylight', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'] as const
export type LightColor = (typeof LIGHT_COLORS)[number]

/** The swatch a kid sees, and what Home Assistant is sent. The two whites go
 *  as a colour temperature where the bulb has one. */
export const COLOR_SWATCH: Record<LightColor, { label: string; rgb: [number, number, number]; kelvin?: number }> = {
  warm: { label: 'Cosy', rgb: [255, 180, 107], kelvin: 2700 },
  daylight: { label: 'Bright white', rgb: [255, 244, 229], kelvin: 5000 },
  red: { label: 'Red', rgb: [255, 40, 40] },
  orange: { label: 'Orange', rgb: [255, 130, 20] },
  yellow: { label: 'Yellow', rgb: [255, 220, 40] },
  green: { label: 'Green', rgb: [40, 220, 80] },
  teal: { label: 'Teal', rgb: [20, 210, 200] },
  blue: { label: 'Blue', rgb: [40, 90, 255] },
  purple: { label: 'Purple', rgb: [150, 70, 255] },
  pink: { label: 'Pink', rgb: [255, 80, 180] },
}

/** Brightness steps on the tablet: big buttons, not a fiddly slider. */
export const BRIGHTNESS_STEPS = [
  { pct: 10, label: 'Night light' },
  { pct: 40, label: 'Low' },
  { pct: 70, label: 'Medium' },
  { pct: 100, label: 'Bright' },
] as const

/** One light as the wall reports it and the tablet shows it. */
export interface RoomLight {
  id: string
  name: string
  on: boolean
  unavailable: boolean
  /** 1–100 while on and dimmable. */
  brightness: number | null
  rgb: [number, number, number] | null
  dims: boolean
  colors: boolean
  whites: boolean
}

const COLOR_MODES = ['hs', 'xy', 'rgb', 'rgbw', 'rgbww']
const ENTITY = /^light\.[a-z0-9_]+$/

const nameOf = (s: HaState) => s.attributes.friendly_name?.trim() || s.entity_id.split('.')[1].replace(/_/g, ' ')

/** Home Assistant's lights → what the wall reports to Symphony. */
export function roomLights(states: HaState[]): RoomLight[] {
  return states.filter((s) => ENTITY.test(s.entity_id)).map((s) => {
    const a = s.attributes
    const modes = Array.isArray(a.supported_color_modes) ? (a.supported_color_modes as string[]) : []
    const b = a.brightness
    const rgb = Array.isArray(a.rgb_color) && a.rgb_color.length === 3 && a.rgb_color.every((n) => typeof n === 'number')
      ? (a.rgb_color as number[]).map((n) => Math.max(0, Math.min(255, Math.round(n)))) as [number, number, number]
      : null
    const on = s.state === 'on'
    return {
      id: s.entity_id,
      name: nameOf(s),
      on,
      unavailable: s.state === 'unavailable',
      brightness: on && typeof b === 'number' ? Math.max(1, Math.min(100, Math.round((b / 255) * 100))) : null,
      rgb: on ? rgb : null,
      dims: modes.some((m) => m !== 'onoff'),
      colors: modes.some((m) => COLOR_MODES.includes(m)),
      whites: modes.includes('color_temp') || modes.some((m) => COLOR_MODES.includes(m)),
    }
  }).sort((x, y) => x.name.localeCompare(y.name))
}

/** The same report again? (The wall writes only on a change, or a minute on.) */
export function sameReport(a: RoomLight[], b: RoomLight[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** An ask from a tablet, as the server hands it to the wall. */
export interface LightAsk { id: string; entity_id: string; is_on: boolean; brightness: number | null; color: string | null }

const isColor = (c: string | null): c is LightColor => c != null && (LIGHT_COLORS as readonly string[]).includes(c)

/** The Home Assistant call for an ask: light.turn_off, or light.turn_on with
 *  a brightness and a colour the bulb can show. Null for an ask the wall
 *  won't carry out (not a light, or one Home Assistant doesn't have). */
export function serviceFor(ask: LightAsk, lights: RoomLight[]): { name: 'turn_on' | 'turn_off'; data: Record<string, unknown> } | null {
  const light = lights.find((l) => l.id === ask.entity_id)
  if (!ENTITY.test(ask.entity_id) || !light) return null
  if (!ask.is_on) return { name: 'turn_off', data: { entity_id: ask.entity_id } }
  const data: Record<string, unknown> = { entity_id: ask.entity_id }
  if (light.dims && typeof ask.brightness === 'number') data.brightness_pct = Math.max(1, Math.min(100, Math.round(ask.brightness)))
  if (isColor(ask.color)) {
    const sw = COLOR_SWATCH[ask.color]
    // Home Assistant turns a colour temperature into a colour for a bulb
    // without a white mode of its own.
    if (sw.kelvin && light.whites) data.color_temp_kelvin = sw.kelvin
    else if (!sw.kelvin && light.colors) data.rgb_color = sw.rgb
  }
  return { name: 'turn_on', data }
}

/** The wall reports at least once a minute; quiet for three and the tablet
 *  says the lights aren't answering. */
export const STALE_MS = 3 * 60_000
export function isStale(reportedAt: Date | null, now: number): boolean {
  return !reportedAt || now - reportedAt.getTime() > STALE_MS
}

/** The swatch nearest the light's colour now, to show it picked. */
export function nearestColor(rgb: [number, number, number] | null): LightColor | null {
  if (!rgb) return null
  let best: LightColor | null = null
  let bestD = Infinity
  for (const c of LIGHT_COLORS) {
    const s = COLOR_SWATCH[c].rgb
    const d = (s[0] - rgb[0]) ** 2 + (s[1] - rgb[1]) ** 2 + (s[2] - rgb[2]) ** 2
    if (d < bestD) { bestD = d; best = c }
  }
  return bestD < 9000 ? best : null
}

/** The brightness step nearest the light's brightness now. */
export function nearestStep(brightness: number | null): number | null {
  if (brightness == null) return null
  return BRIGHTNESS_STEPS.reduce((a, s) => (Math.abs(s.pct - brightness) < Math.abs(a - brightness) ? s.pct : a), BRIGHTNESS_STEPS[0].pct as number)
}
