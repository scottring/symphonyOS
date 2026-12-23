import { useEffect, useRef, useState } from 'react'
import { tripKey, type Trip } from './itinerary'
import { marker, markerKey, reconcile, type AccountTrips, type Snapshot } from './tripSync'

type State = 'checking' | 'offer' | 'empty' | 'synced' | 'conflict' | 'offline' | 'stale'
type Props = {
  user: string
  raw: string | null
  trip: Trip | null
  store: AccountTrips
  paused: boolean
  accept: (t: Trip | null, raw: string | null) => void
}
export function TripConnection({ user, raw, trip, store, paused, accept }: Props) {
  const [state, show] = useState<State>('checking')
  const [candidate, review] = useState<Snapshot | null>(null)
  const [retry, setRetry] = useState(0)
  const choice = useRef<{ action: 'push' | 'pull'; revision: string | null; raw: string | null } | null>(null)
  // A second checklist tap can arrive while the first save is in flight.
  // Wait for its receipt before reading the next server revision.
  const writing = useRef<Promise<void> | null>(null)
  const receive = useRef(accept)
  receive.current = accept
  useEffect(() => {
    if (paused) return
    let cancelled = false,
      busy = false
    let decision = choice.current
    async function run() {
      if (busy || cancelled) return
      busy = true
      const fresh = () => !cancelled && localStorage.getItem(tripKey(user)) === raw
      try {
        if (writing.current) await writing.current
        if (cancelled) return
        const base = marker(user)
        const remote = await store.load(user)
        if (!fresh()) {
          if (!cancelled) show('stale')
          return
        }
        const sameVersion = decision && decision.revision === (remote?.revision ?? null) && decision.raw === raw
        const action = decision && sameVersion ? decision.action : reconcile(trip, base, remote)
        if (decision) {
          decision = null
          choice.current = null
        }
        review(remote)
        if (action === 'conflict' || action === 'offer' || action === 'empty') {
          if (action === 'empty') localStorage.removeItem(markerKey(user))
          show(action)
          return
        }
        let confirmed = remote
        if (action === 'push') {
          show('checking')
          const saving = store.save(user, remote?.revision ?? null, trip)
          writing.current = saving
            .then((result) => {
              const current = marker(user)
              if ((current?.revision ?? null) === (base?.revision ?? null)) {
                localStorage.setItem(
                  markerKey(user),
                  JSON.stringify({
                    revision: result.revision,
                    stamp: result.plan?.when ?? null,
                    removing: !!current?.removing && trip !== null,
                  }),
                )
              }
            })
            .finally(() => {
              writing.current = null
            })
          await writing.current
          confirmed = await saving
        }
        if (!confirmed || !fresh()) {
          if (!cancelled) show('stale')
          return
        }
        if (action === 'pull') {
          const next = confirmed.plan ? JSON.stringify(confirmed.plan) : null
          if (next === null) localStorage.removeItem(tripKey(user))
          else localStorage.setItem(tripKey(user), next)
          receive.current(confirmed.plan, next)
        }
        localStorage.setItem(
          markerKey(user),
          JSON.stringify({ revision: confirmed.revision, stamp: confirmed.plan?.when ?? null }),
        )
        show(confirmed.plan ? 'synced' : 'empty')
      } catch {
        if (!cancelled) show('offline')
      } finally {
        busy = false
      }
    }
    show('checking')
    void run()
    const refresh = () => {
      if (!document.hidden) void run()
    }
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [user, raw, store, trip, paused, retry])
  const select = (action: 'push' | 'pull') => {
    show('checking')
    choice.current = { action, revision: candidate?.revision ?? null, raw }
    setRetry((n) => n + 1)
  }
  return (
    <div className="sc-sync" role="status">
      {state === 'checking' && 'Checking your private trip…'}
      {state === 'offer' && (
        <>
          Saved in this browser. <button onClick={() => select('push')}>Sync this trip to my account</button>
        </>
      )}
      {state === 'synced' && 'Synced privately to your Symphony account'}
      {state === 'empty' && 'No trip saved in your account.'}
      {state === 'offline' && (
        <>
          Can’t verify sync. Your local copy is unchanged.{' '}
          <button onClick={() => setRetry((n) => n + 1)}>Retry</button>
        </>
      )}
      {state === 'stale' && (
        <>
          This trip changed in another tab. <button onClick={() => window.location.reload()}>Reload</button>
        </>
      )}
      {state === 'conflict' && (
        <details>
          <summary>Two versions · choose one</summary>
          <p>
            Sync is paused. The version you choose replaces the other one. Copy your itinerary first if you need
            both.
          </p>
          <button onClick={() => select('pull')}>
            Use account version · {candidate?.plan?.title ?? 'Removed'}
          </button>
          <button onClick={() => select('push')}>Use browser version · {trip?.title ?? 'Removed'}</button>
        </details>
      )}
    </div>
  )
}
