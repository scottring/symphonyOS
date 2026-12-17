import { Suspense, useEffect, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { lazyWithRetry } from '@/lib/lazyWithRetry'
import {
  isFirstRunDoneLocally,
  loadFirstRunSignals,
  markFirstRunDoneLocally,
  needsFirstRun,
} from '@/lib/firstRun'
import { getPendingJoin } from '@/lib/pendingJoin'
import { supabase } from '@/lib/supabase'

// Only a brand-new account ever sees it.
const OnboardingFlow = lazyWithRetry(() => import('./OnboardingFlow').then((m) => ({ default: m.OnboardingFlow })))

type Stage = 'checking' | 'setup' | 'ready'

/**
 * Sits between AuthGate and the Shell. A brand-new account sees the
 * household setup screen once; everyone else passes straight through. The
 * decision is cached per browser after the first check so returning users
 * pay for it only once.
 */
export function FirstRunGate({ user, children }: { user: User; children: ReactNode }) {
  const [stage, setStage] = useState<Stage>(() => {
    // Dev preview: localStorage.setItem('symphony.firstRun.force', '1') shows
    // the setup screen on any account without touching its data.
    if (import.meta.env.DEV && localStorage.getItem('symphony.firstRun.force') === '1') return 'setup'
    // A paired display (anonymous sign-in) has no household of its own to
    // set up; it goes straight to the wall.
    if (user.is_anonymous) return 'ready'
    return isFirstRunDoneLocally(user.id) ? 'ready' : 'checking'
  })

  useEffect(() => {
    if (stage !== 'checking') return
    let live = true
    loadFirstRunSignals(user.id)
      .then(async (signals) => {
        if (!live) return
        if (needsFirstRun(signals)) {
          // Invited to a household: join it, rather than setting up a new one.
          // The browser may remember the invite; otherwise ask the server
          // whether this address has a live one (an invitee who signed up
          // without the link, B04).
          let invite = getPendingJoin()
          if (!invite) {
            try { const { data } = await supabase.rpc('my_pending_invitation'); invite = (data as { token?: string } | null)?.token ?? null } catch { invite = null }
          }
          if (!live) return
          if (invite) { window.location.replace(`/join/${invite}`); return }
          setStage('setup')
        } else {
          markFirstRunDoneLocally(user.id)
          setStage('ready')
        }
      })
      .catch((err) => {
        // Never lock someone out of the app over a failed check.
        console.warn('[first-run] check failed:', err)
        if (live) setStage('ready')
      })
    return () => { live = false }
  }, [stage, user.id])

  const loading = (
    <div className="min-h-screen bg-bg-base flex items-center justify-center">
      <p className="text-neutral-500">Loading...</p>
    </div>
  )

  if (stage === 'checking') return loading

  if (stage === 'setup') {
    return (
      <Suspense fallback={loading}>
        <OnboardingFlow
          user={user}
          onDone={() => {
            markFirstRunDoneLocally(user.id)
            setStage('ready')
          }}
        />
      </Suspense>
    )
  }

  return <>{children}</>
}
