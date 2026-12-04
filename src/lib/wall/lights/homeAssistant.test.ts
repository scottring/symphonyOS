import { describe, expect, it } from 'vitest'
import { HA_AUTH_STATE, authCodeFrom, authorizeUrl, lightsSummary, readTokens, tokenBody, wallLights, withTapped, type HaState, type WallLight } from './homeAssistant'

const ORIGIN = 'https://app.symphony-os.com'
const st = (entity_id: string, state: string, attributes: HaState['attributes'] = {}): HaState => ({ entity_id, state, attributes })

describe('Home Assistant for the wall’s lights', () => {
  it('sends the wall to Home Assistant’s login on the Pi and back to /wall-v2', () => {
    const url = new URL(authorizeUrl(ORIGIN))
    expect(url.origin).toBe('http://127.0.0.1:8123')
    expect(url.pathname).toBe('/auth/authorize')
    expect(url.searchParams.get('client_id')).toBe('https://app.symphony-os.com/')
    expect(url.searchParams.get('redirect_uri')).toBe('https://app.symphony-os.com/wall-v2')
    expect(url.searchParams.get('state')).toBe(HA_AUTH_STATE)
  })

  it('only takes a code that comes back with its own state', () => {
    expect(authCodeFrom(`?code=abc&state=${HA_AUTH_STATE}`)).toBe('abc')
    expect(authCodeFrom('?code=abc&state=someone-else')).toBeNull()
    expect(authCodeFrom('')).toBeNull()
  })

  it('asks for tokens with a code, then refreshes, keeping the refresh token', () => {
    expect(Object.fromEntries(tokenBody(ORIGIN, { code: 'c1' }))).toEqual({ grant_type: 'authorization_code', code: 'c1', client_id: 'https://app.symphony-os.com/' })
    expect(Object.fromEntries(tokenBody(ORIGIN, { refresh: 'r1' }))).toEqual({ grant_type: 'refresh_token', refresh_token: 'r1', client_id: 'https://app.symphony-os.com/' })
    expect(readTokens({ access_token: 'a', refresh_token: 'r', expires_in: 1800 }, 1000)).toEqual({ access: 'a', refresh: 'r', expiresAt: 1000 + 1_800_000 })
    expect(readTokens({ access_token: 'a2', expires_in: 1800 }, 0, 'r')).toEqual({ access: 'a2', refresh: 'r', expiresAt: 1_800_000 })
  })

  it('reads the bulbs and scenes by name; brightness as a percent when on', () => {
    const { lights, scenes } = wallLights([
      st('light.kaleb_lamp', 'off', { friendly_name: 'Kaleb’s lamp' }),
      st('light.ella_ceiling', 'on', { friendly_name: 'Ella’s ceiling', brightness: 128 }),
      st('light.hall', 'unavailable', {}),
      st('switch.fan', 'on', { friendly_name: 'Fan' }),
      st('scene.bedtime', 'scening', { friendly_name: 'Bedtime' }),
    ])
    expect(lights.map((l) => [l.name, l.on, l.brightness, l.unavailable])).toEqual([
      ['Ella’s ceiling', true, 50, false],
      ['hall', false, null, true],
      ['Kaleb’s lamp', false, null, false],
    ])
    expect(scenes).toEqual([{ id: 'scene.bedtime', name: 'Bedtime' }])
  })

  it('sums the lights up for the Lights tile', () => {
    const l = (on: boolean) => ({ id: String(Math.random()), name: 'x', on, unavailable: false, brightness: null })
    expect(lightsSummary([])).toBe('No lights yet')
    expect(lightsSummary([l(false), l(false)])).toBe('All off')
    expect(lightsSummary([l(true), l(false)])).toBe('1 on')
    expect(lightsSummary([l(true), l(true)])).toBe('All on')
  })

  it('keeps a tapped light as tapped until Home Assistant agrees or the wait runs out', () => {
    // 2026-12-04 on the Pi: the read right after a tap still had the old state
    // (the bulb reports back a moment later), so the tile flipped back for 15s.
    const light = (id: string, on: boolean): WallLight => ({ id, name: id, on, unavailable: false, brightness: null })
    const tapped = new Map([['light.a', { on: false, until: 10_000 }], ['light.b', { on: true, until: 10_000 }]])
    // Home Assistant still says on for a, and already agrees for b.
    const seen = withTapped([light('light.a', true), light('light.b', true), light('light.c', true)], tapped, 5_000)
    expect(seen.map((l) => l.on)).toEqual([false, true, true])
    expect([...tapped.keys()]).toEqual(['light.a'])
    // Past the wait, Home Assistant's word stands and the tap is forgotten.
    expect(withTapped([light('light.a', true)], tapped, 10_001)[0].on).toBe(true)
    expect(tapped.size).toBe(0)
  })
})
