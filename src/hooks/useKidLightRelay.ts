// src/hooks/useKidLightRelay.ts
//
// The kitchen wall carries out the kids' light asks (Scott, 2026-12-10).
// Only here does Home Assistant answer (useHomeLights), so while it does,
// the wall:
//   * reports the lights to Symphony on a change, and at least once a
//     minute so the tablets know it's listening;
//   * hears each new ask at once (Realtime), and looks again every 20
//     seconds in case it missed one, and carries each out through Home
//     Assistant. The server has already checked that the tablet asked for
//     its own light; the wall carries out only what serviceFor allows.
// Anywhere Home Assistant doesn't answer, this does nothing.

import { useEffect, useRef } from 'react'
import type { HomeLights } from '@/hooks/useHomeLights'
import { sameReport, serviceFor, type RoomLight } from '@/lib/wall/lights/kidLights'
import { onNewLightAsk, reportRoomLights, takeLightAsks } from '@/lib/wall/lights/kidLightsApi'

const REPORT_EVERY_MS = 60_000
const LOOK_EVERY_MS = 20_000

export function useKidLightRelay(home: Pick<HomeLights, 'status' | 'room' | 'callService'>): void {
  const ready = home.status === 'ready'
  const room = useRef<RoomLight[]>(home.room)
  room.current = home.room
  const call = useRef(home.callService)
  call.current = home.callService
  const last = useRef<{ lights: RoomLight[]; at: number } | null>(null)

  // Report on a change, or once a minute.
  useEffect(() => {
    if (!ready) return
    const report = () => {
      const prev = last.current
      if (prev && sameReport(prev.lights, room.current) && Date.now() - prev.at < REPORT_EVERY_MS) return
      const lights = room.current
      void reportRoomLights(lights).then((ok) => { if (ok) last.current = { lights, at: Date.now() } })
    }
    report()
    const t = setInterval(report, 15_000)
    return () => clearInterval(t)
  }, [ready])
  useEffect(() => {
    if (!ready || !last.current || sameReport(last.current.lights, home.room)) return
    const lights = home.room
    void reportRoomLights(lights).then((ok) => { if (ok) last.current = { lights, at: Date.now() } })
  }, [ready, home.room])

  // Carry out the asks.
  useEffect(() => {
    if (!ready) return
    let busy = false
    let again = false
    const work = async () => {
      if (busy) { again = true; return }
      busy = true
      try {
        do {
          again = false
          for (const ask of await takeLightAsks()) {
            const svc = serviceFor(ask, room.current)
            if (svc) await call.current('light', svc.name, svc.data)
          }
        } while (again)
      } finally { busy = false }
    }
    void work()
    const stop = onNewLightAsk(() => void work())
    const t = setInterval(() => void work(), LOOK_EVERY_MS)
    return () => { stop(); clearInterval(t) }
  }, [ready])
}
