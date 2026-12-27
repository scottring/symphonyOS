import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { parseTrip, tripKey, type Trip } from '../campus/itinerary'
import { isNewYork } from '../campus/newYorkRoute'
import { accountTrips, marker, markerKey, reconcile } from '../campus/tripSync'

// Read-only. Travel owns sync writes and conflict resolution. A shared
// screen passes null, so it never reads either private store.
export function useNewYorkPlan(user: string | null) {
  const [state, setState] = useState<{ user: string; plan: Trip | null }>()
  useEffect(() => {
    if (!user) return
    let version = 0
    const read = async () => {
      const request = ++version
      let local: Trip | null = null
      let base = null
      try {
        const raw = localStorage.getItem(tripKey(user))
        if (raw) local = parseTrip(raw)
        base = marker(user)
      } catch { /* Browser storage unavailable. Never write to it here. */ }
      const publish = (plan: Trip | null) => {
        if (version === request) setState({ user, plan: plan && isNewYork(plan) &&
          plan.first === '2026-12-24' && plan.last === '2026-12-27' ? plan : null })
      }
      if (local || base?.removing) publish(local)
      try {
        const remote = await accountTrips(supabase).load(user)
        publish(reconcile(local, base, remote) === 'pull' ? remote?.plan ?? null : local)
      } catch { publish(local) }
    }
    const storage = (e: StorageEvent) => {
      if (!e.key || e.key === tripKey(user) || e.key === markerKey(user)) void read()
    }
    void read()
    window.addEventListener('focus', read)
    window.addEventListener('storage', storage)
    return () => {
      version++
      window.removeEventListener('focus', read)
      window.removeEventListener('storage', storage)
    }
  }, [user])
  return state?.user === user ? state.plan : null
}
