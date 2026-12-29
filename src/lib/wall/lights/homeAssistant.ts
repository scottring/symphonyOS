// Lights on the kitchen wall (Scott, 2026-12-04): the kids' Matter bulbs,
// which Apple Home controls, are shared with Home Assistant (a second Matter
// controller) running on the wall Pi itself. The wall switches them through
// Home Assistant's REST API on the Pi's loopback: the wall is an https page,
// so 127.0.0.1 is the only address it may reach (CSP connect-src plus the
// kiosk's LocalNetworkAccessAllowedForUrls policy), as with the energy bridge.
//
// Signing in: Home Assistant's own login flow (IndieAuth-style, client_id =
// this site). Home Assistant trusts its loopback for one "Kitchen wall" user
// and skips the login form, so one tap connects the wall and no token or
// password is ever typed or stored anywhere but the wall's own browser.
//
// PURE helpers here; the hook (useHomeLights) does the fetching.

export const HA_URL = 'http://127.0.0.1:8123'
/** The state we send to Home Assistant's login and look for on the way back. */
export const HA_AUTH_STATE = 'symphony-wall-lights'
/** Where the wall keeps its Home Assistant refresh token (this browser only). */
export const HA_REFRESH_KEY = 'symphony.homeAssistant.refresh'

export interface HaState {
  entity_id: string
  state: string
  /** When the state last changed (ISO), as Home Assistant reports it. */
  last_changed?: string
  attributes: { friendly_name?: string; brightness?: number | null; [k: string]: unknown }
}

export interface WallLight {
  id: string
  name: string
  on: boolean
  /** Home Assistant can't reach it (bulb off at the switch, out of range). */
  unavailable: boolean
  /** 0–100, when the bulb dims and is on. */
  brightness: number | null
}

export interface WallScene { id: string; name: string }

export interface HaTokens { access: string; refresh: string; expiresAt: number }

/** The wall's client id and where Home Assistant sends it back. */
export function clientId(origin: string): string { return `${origin}/` }
export function redirectUri(origin: string): string { return `${origin}/wall-v2` }

/** Home Assistant's login page for this site. */
export function authorizeUrl(origin: string): string {
  const q = new URLSearchParams({ client_id: clientId(origin), redirect_uri: redirectUri(origin), state: HA_AUTH_STATE })
  return `${HA_URL}/auth/authorize?${q}`
}

/** The code Home Assistant sent back to the wall, if this load is that return. */
export function authCodeFrom(search: string): string | null {
  const q = new URLSearchParams(search)
  return q.get('state') === HA_AUTH_STATE ? q.get('code') : null
}

/** The form body for /auth/token: a code the first time, a refresh after. */
export function tokenBody(origin: string, grant: { code: string } | { refresh: string }): URLSearchParams {
  return 'code' in grant
    ? new URLSearchParams({ grant_type: 'authorization_code', code: grant.code, client_id: clientId(origin) })
    : new URLSearchParams({ grant_type: 'refresh_token', refresh_token: grant.refresh, client_id: clientId(origin) })
}

/** Home Assistant's token reply → what the wall keeps. A refresh reply carries
 *  no new refresh token, so the old one stays. */
export function readTokens(json: { access_token: string; refresh_token?: string; expires_in: number }, now: number, refresh?: string): HaTokens {
  return { access: json.access_token, refresh: json.refresh_token ?? refresh ?? '', expiresAt: now + json.expires_in * 1000 }
}

const nameOf = (s: HaState) => s.attributes.friendly_name?.trim() || s.entity_id.split('.')[1].replace(/_/g, ' ')

/** The bulbs and scenes, by name: what the wall's Lights screen shows. */
export function wallLights(states: HaState[]): { lights: WallLight[]; scenes: WallScene[] } {
  const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name)
  const lights = states.filter((s) => s.entity_id.startsWith('light.')).map((s) => {
    const b = s.attributes.brightness
    return {
      id: s.entity_id, name: nameOf(s), on: s.state === 'on', unavailable: s.state === 'unavailable',
      brightness: s.state === 'on' && typeof b === 'number' ? Math.max(1, Math.round((b / 255) * 100)) : null,
    }
  }).sort(byName)
  const scenes = states.filter((s) => s.entity_id.startsWith('scene.') && s.state !== 'unavailable').map((s) => ({ id: s.entity_id, name: nameOf(s) })).sort(byName)
  return { lights, scenes }
}

/** A tap on the wall, held until Home Assistant reports it. */
export interface Tapped { on: boolean; until: number }

/** The lights as the wall shows them: a light just tapped keeps the tapped
 *  state until Home Assistant agrees or `until` passes (the bulb reports back
 *  a moment after the switch, so the first read after a tap is often stale).
 *  Settled or expired taps are dropped from `tapped`. */
export function withTapped(lights: WallLight[], tapped: Map<string, Tapped>, now: number): WallLight[] {
  return lights.map((l) => {
    const t = tapped.get(l.id)
    if (!t) return l
    if (t.on === l.on || now > t.until) { tapped.delete(l.id); return l }
    return { ...l, on: t.on }
  })
}

/** "2 on", "All off", for the Lights tile. */
export function lightsSummary(lights: WallLight[]): string {
  const on = lights.filter((l) => l.on).length
  if (!lights.length) return 'No lights yet'
  return on === 0 ? 'All off' : on === lights.length && on > 1 ? 'All on' : `${on} on`
}

// House warnings on the wall (Scott, 2026-12-18): only Away mode and a heater
// left on, nothing else from the house (never the lock). Heaters are the
// switches named *_heater in Home Assistant (the house repo names them so);
// each turns itself off 2 hours after it came on, and at 11 pm.

export interface HouseWarning {
  id: string
  kind: 'away' | 'heater' | 'washer' | 'dryer' | 'dishwasher' | 'ev'
  text: string
  /** Timing or context for the household message. */
  note: string
}

const HEATER_LIMIT_MS = 2 * 60 * 60 * 1000
const clock = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '')

/** When a heater that came on at `since` will be turned off: 2 hours later,
 *  or 11 pm, whichever is first. */
export function heaterOffAt(since: Date): Date {
  const limit = new Date(since.getTime() + HEATER_LIMIT_MS)
  const night = new Date(since); night.setHours(23, 0, 0, 0)
  return since < night && night < limit ? night : limit
}

export function houseWarnings(states: HaState[]): HouseWarning[] {
  const out: HouseWarning[] = []
  if (states.some((s) => s.entity_id === 'input_boolean.away_mode' && s.state === 'on')) {
    out.push({ id: 'input_boolean.away_mode', kind: 'away', text: 'Away mode is on', note: 'Heaters stay off until it’s turned off' })
  }
  for (const s of states) {
    if (!/^switch\.[a-z0-9_]+_heater$/.test(s.entity_id) || s.state !== 'on') continue
    const since = s.last_changed ? new Date(s.last_changed) : null
    out.push({
      id: s.entity_id, kind: 'heater', text: `${nameOf(s)} is on`,
      note: since && !Number.isNaN(since.getTime()) ? `Turns off by itself at ${clock(heaterOffAt(since))}` : 'Turns off by itself after 2 hours',
    })
  }
  return out
}
