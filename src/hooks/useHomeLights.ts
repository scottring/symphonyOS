// src/hooks/useHomeLights.ts
//
// The house's lights on the kitchen wall (see src/lib/wall/lights). Talks to
// Home Assistant on the wall Pi's loopback; anywhere else there's no Home
// Assistant, `status` stays 'absent' and the wall's Lights button stays
// hidden. Signing in is one tap on the wall (Home Assistant trusts its own
// loopback for the wall's user); the refresh token stays in this browser.

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  HA_REFRESH_KEY, HA_URL, authCodeFrom, authorizeUrl, readTokens, tokenBody, wallLights,
  type HaState, type HaTokens, type WallLight, type WallScene,
} from '@/lib/wall/lights/homeAssistant'

const POLL_MS = 15_000
/** No Home Assistant here: look again now and then, quietly. */
const ABSENT_RETRY_MS = 5 * 60_000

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
  const tokens = useRef<HaTokens | null>(null)
  const kick = useRef<() => void>(() => {})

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
        const next = wallLights((await res.json()) as HaState[])
        if (!stopped) { setLights(next.lights); setScenes(next.scenes); setStatus('ready') }
        later(POLL_MS)
      } catch {
        // Unreachable: not the wall Pi, or Home Assistant is restarting.
        if (stopped) return
        setStatus((s) => (s === 'ready' || s === 'error' ? 'error' : 'absent'))
        later(tokens.current || readRefresh() ? POLL_MS : ABSENT_RETRY_MS)
      }
    }
    kick.current = () => later(0)
    void poll()
    return () => { stopped = true; clearTimeout(timer) }
  }, [call])

  const service = useCallback(async (domain: string, name: string, data: Record<string, unknown>) => {
    await call(`/api/services/${domain}/${name}`, data)
    kick.current()
  }, [call])

  const toggle = useCallback(async (id: string) => {
    // Show the change at once; the next read settles it.
    setLights((ls) => ls.map((l) => (l.id === id ? { ...l, on: !l.on } : l)))
    await service('light', 'toggle', { entity_id: id })
  }, [service])

  const runScene = useCallback((id: string) => service('scene', 'turn_on', { entity_id: id }), [service])

  const allOff = useCallback(async () => {
    setLights((ls) => ls.map((l) => ({ ...l, on: false })))
    await service('light', 'turn_off', { entity_id: 'all' })
  }, [service])

  const connect = useCallback(() => { window.location.assign(authorizeUrl(window.location.origin)) }, [])

  return { status, lights, scenes, connect, toggle, runScene, allOff }
}
