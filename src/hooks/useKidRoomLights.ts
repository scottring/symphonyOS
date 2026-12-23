// src/hooks/useKidRoomLights.ts
//
// One kid's room lights on their tablet (Scott, 2026-12-10). The tablet
// reads only the lights a grown-up gave it in Settings → Displays (the
// server filters them) and asks Symphony for a change; the kitchen wall
// carries it out through Home Assistant (useKidLightRelay). A grown-up
// looking at /kid/<member id> sees the lights that kid's tablet has.
//
// A tap shows at once and holds until the wall reports it, or ten seconds.

import { useCallback, useEffect, useState } from 'react'
import { listDisplays, myDisplay } from '@/lib/display/pairing'
import { isStale, type LightColor } from '@/lib/wall/lights/kidLights'
import { askLightChange, listRoomLights, type ReportedLight } from '@/lib/wall/lights/kidLightsApi'

const OPEN_POLL_MS = 4_000
const CLOSED_POLL_MS = 60_000
const HOLD_MS = 10_000

export interface KidRoomLights {
  lights: ReportedLight[]
  /** The wall hasn't reported for a while: the lights aren't answering. */
  quiet: boolean
  change: (id: string, to: { on: boolean; brightness?: number | null; color?: LightColor | null }) => void
}

interface Held { on: boolean; brightness?: number | null; color?: LightColor | null; until: number }

export function useKidRoomLights(memberId: string, viaDisplay: boolean, open: boolean): KidRoomLights | null {
  const [ids, setIds] = useState<string[] | null>(null)
  const [lights, setLights] = useState<ReportedLight[]>([])
  const [now, setNow] = useState(() => Date.now())
  const [held, setHeld] = useState<Record<string, Held>>({})

  // Which lights this kid's tablet has.
  useEffect(() => {
    let live = true
    const load = async () => {
      try {
        if (viaDisplay) { const d = await myDisplay(); if (live) setIds(d?.lightEntityIds ?? []) }
        else {
          const ds = await listDisplays()
          const mine = ds.filter((d) => !d.revokedAt && d.familyMemberId === memberId).flatMap((d) => d.lightEntityIds)
          if (live) setIds([...new Set(mine)])
        }
      } catch { if (live) setIds([]) }
    }
    void load()
    const t = setInterval(() => void load(), 5 * 60_000)
    return () => { live = false; clearInterval(t) }
  }, [memberId, viaDisplay])

  const read = useCallback(async () => {
    if (!ids || ids.length === 0) return
    try {
      const all = await listRoomLights()
      setLights(all.filter((l) => ids.includes(l.id)))
      setNow(Date.now())
    } catch { /* offline, or the server has no lights yet */ }
  }, [ids])

  useEffect(() => {
    void read()
    const t = setInterval(() => void read(), open ? OPEN_POLL_MS : CLOSED_POLL_MS)
    return () => clearInterval(t)
  }, [read, open])

  const change = useCallback((id: string, to: { on: boolean; brightness?: number | null; color?: LightColor | null }) => {
    const at = Date.now()
    setHeld((h) => ({ ...h, [id]: { ...to, until: at + HOLD_MS } }))
    setNow(at)
    void askLightChange(id, to).then((ok) => {
      // Not taken (offline, or too many taps): show the light as it really is.
      if (!ok) setHeld((h) => (h[id]?.until === at + HOLD_MS ? Object.fromEntries(Object.entries(h).filter(([k]) => k !== id)) : h))
      setTimeout(() => void read(), 1_500)
    })
  }, [read])

  if (!ids || ids.length === 0) return null
  // A tap holds until the wall reports the light that way, or ten seconds.
  const shown = lights.map((l) => {
    const h = held[l.id]
    if (!h || now > h.until || (h.on === l.on && (h.brightness == null || !l.on || Math.abs((l.brightness ?? 0) - h.brightness) <= 3))) return l
    return { ...l, on: h.on, brightness: h.on ? (h.brightness ?? l.brightness) : null }
  })
  const newest = lights.reduce<Date | null>((a, l) => (!a || l.reportedAt > a ? l.reportedAt : a), null)
  return { lights: shown, quiet: lights.length === 0 || isStale(newest, now), change }
}
