// src/hooks/useHomeLights.ts
//
// The house's lights on the kitchen wall (see src/lib/wall/lights). Talks to
// Home Assistant on the wall Pi's loopback; anywhere else there's no Home
// Assistant, `status` stays 'absent' and the wall's Lights button stays
// hidden. Signing in is one tap on the wall (Home Assistant trusts its own
// loopback for the wall's user); the refresh token stays in this browser.

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  HA_REFRESH_KEY, HA_URL, authCodeFrom, authorizeUrl, houseWarnings, readTokens, tokenBody, wallLights, withTapped,
  type HaState, type HaTokens, type HouseWarning, type Tapped, type WallLight, type WallScene,
} from '@/lib/wall/lights/homeAssistant'
import { applianceObserver, MAX_GAP } from '@/lib/wall/energy/applianceStatus'
import { roomLights, type RoomLight } from '@/lib/wall/lights/kidLights'

const POLL_MS = 15_000
/** No Home Assistant here: look again now and then, quietly. */
const ABSENT_RETRY_MS = 5 * 60_000
/** How long a tap holds against Home Assistant's older word. */
const TAP_HOLD_MS = 10_000
/** Read again this soon after a tap, once the bulb has had time to report. */
const AFTER_TAP_MS = 1_500

export type HomeLightsStatus = 'absent' | 'signed-out' | 'ready' | 'error'

export interface HomeLights {
  status: HomeLightsStatus
  lights: WallLight[]
  scenes: WallScene[]
  /** Open Home Assistant's login, which comes straight back to the wall. */
  connect: () => void
  toggle: (id: string) => Promise<void>
  runScene: (id: string) => Promise<void>
  allOff: () => Promise<void>
  /** Every light with its colour support, for the kids' tablets (the wall
   *  reports these to Symphony; see useKidLightRelay). */
  room: RoomLight[]
  /** Household notices for the Overview, including read-only appliance states. */
  warnings: HouseWarning[]
  /** Call a Home Assistant service, then read the lights again soon. */
  callService: (domain: string, name: string, data: Record<string, unknown>) => Promise<void>
}

const readRefresh = () => { try { return localStorage.getItem(HA_REFRESH_KEY) } catch { return null } }
const writeRefresh = (t: string | null) => {
  try { if (t) localStorage.setItem(HA_REFRESH_KEY, t); else localStorage.removeItem(HA_REFRESH_KEY) } catch { /* private mode */ }
}

async function getTokens(grant: { code: string } | { refresh: string }): Promise<HaTokens | null> {
  const res = await fetch(`${HA_URL}/auth/token`, { method: 'POST', body: tokenBody(window.location.origin, grant) })
  if (!res.ok) return null
  return readTokens(await res.json(), Date.now(), 'refresh' in grant ? grant.refresh : undefined)
}

export function useHomeLights(): HomeLights {
  const [status, setStatus] = useState<HomeLightsStatus>('absent')
  const [lights, setLights] = useState<WallLight[]>([])
  const [scenes, setScenes] = useState<WallScene[]>([])
  const [room, setRoom] = useState<RoomLight[]>([])
  const [warnings, setWarnings] = useState<HouseWarning[]>([])
  const tokens = useRef<HaTokens | null>(null)
  const kick = useRef<(ms: number) => void>(() => {})
  const tapped = useRef(new Map<string, Tapped>())
  const shown = useRef<WallLight[]>([])
  shown.current = lights

  /** A fresh access token, refreshing it when it's about to lapse. */
  const access = useCallback(async (): Promise<string | null> => {
    const t = tokens.current
    if (t && t.expiresAt - Date.now() > 60_000) return t.access
    const refresh = t?.refresh || readRefresh()
    if (!refresh) return null
    const next = await getTokens({ refresh })
    if (!next) { writeRefresh(null); tokens.current = null; return null }
    tokens.current = next
    return next.access
  }, [])

  const call = useCallback(async (path: string, body?: unknown): Promise<Response | null> => {
    const token = await access()
    if (!token) { setStatus('signed-out'); return null }
    return fetch(`${HA_URL}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    })
  }, [access])

  useEffect(() => {
    let stopped = false
    const appliances = applianceObserver()
    let expiry: ReturnType<typeof setTimeout> | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const later = (ms: number) => { clearTimeout(timer); if (!stopped) timer = setTimeout(poll, ms) }
    async function poll() {
      try {
        // Back from Home Assistant's login: trade the code, tidy the address.
        const code = authCodeFrom(window.location.search)
        if (code) {
          const got = await getTokens({ code })
          window.history.replaceState(null, '', window.location.pathname)
          if (got) { tokens.current = got; writeRefresh(got.refresh) }
        }
        if (!tokens.current && !readRefresh()) {
          // Is Home Assistant here at all? Any answer means yes.
          await fetch(`${HA_URL}/api/`, { cache: 'no-store' })
          if (!stopped) setStatus('signed-out')
          return later(POLL_MS)
        }
        const res = await call('/api/states')
        if (!res) return later(POLL_MS)
        if (res.status === 401) { tokens.current = null; writeRefresh(null); if (!stopped) setStatus('signed-out'); return later(POLL_MS) }
        if (!res.ok) throw new Error(String(res.status))
        const states = (await res.json()) as HaState[]
        const next = wallLights(states)
        if (!stopped) {
          const now = Date.now()
          setLights(withTapped(next.lights, tapped.current, now))
          setScenes(next.scenes)
          setRoom(roomLights(states))
          const house = houseWarnings(states)
          setWarnings([...house, ...appliances(states, now)])
          // A stalled request may never enter catch. Expire the Sense messages anyway.
          clearTimeout(expiry)
          expiry = setTimeout(() => setWarnings(house), MAX_GAP)
          setStatus('ready')
        }
        later(POLL_MS)
      } catch {
        appliances([], Date.now())
        // Unreachable: not the wall Pi, or Home Assistant is restarting.
        if (stopped) return
        setStatus((s) => (s === 'ready' || s === 'error' ? 'error' : 'absent'))
        later(tokens.current || readRefresh() ? POLL_MS : ABSENT_RETRY_MS)
      }
    }
    kick.current = (ms) => later(ms)
    void poll()
    return () => { stopped = true; clearTimeout(timer); clearTimeout(expiry) }
  }, [call])

  const service = useCallback(async (domain: string, name: string, data: Record<string, unknown>) => {
    await call(`/api/services/${domain}/${name}`, data)
    kick.current(AFTER_TAP_MS)
  }, [call])

  /** Show these lights as switched at once, and hold that until Home Assistant agrees. */
  const hold = useCallback((ids: string[], on: boolean) => {
    const until = Date.now() + TAP_HOLD_MS
    for (const id of ids) tapped.current.set(id, { on, until })
    setLights((ls) => ls.map((l) => (ids.includes(l.id) ? { ...l, on } : l)))
  }, [])

  const toggle = useCallback(async (id: string) => {
    const light = shown.current.find((l) => l.id === id)
    if (!light) return
    // Say on or off outright, so a quick second tap means what it shows.
    const on = !light.on
    hold([id], on)
    await service('light', on ? 'turn_on' : 'turn_off', { entity_id: id })
  }, [hold, service])

  const runScene = useCallback((id: string) => service('scene', 'turn_on', { entity_id: id }), [service])

  const allOff = useCallback(async () => {
    hold(shown.current.filter((l) => l.on).map((l) => l.id), false)
    await service('light', 'turn_off', { entity_id: 'all' })
  }, [hold, service])

  const connect = useCallback(() => { window.location.assign(authorizeUrl(window.location.origin)) }, [])

  return { status, lights, scenes, connect, toggle, runScene, allOff, room, warnings, callService: service }
}
