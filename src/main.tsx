import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import * as Sentry from '@sentry/react'

// Initialize Sentry for error tracking
if (import.meta.env.PROD && import.meta.env.VITE_SENTRY_DSN) {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    integrations: [
      Sentry.browserTracingIntegration(),
    ],
    // Performance Monitoring — sample 20% of transactions (errors are still
    // captured at 100% regardless; this only trims performance-trace volume/cost
    // ahead of opening the app up beyond the household).
    tracesSampleRate: 0.2,
    // Session Replay: the integration itself joins after first paint (lib/sentryReplay)
    replaysSessionSampleRate: 0.1, // 10% of sessions
    replaysOnErrorSampleRate: 1.0, // 100% of sessions with errors
    environment: import.meta.env.MODE,
    
    // Filter out certain errors
    ignoreErrors: [
      // Browser extensions
      'top.GLOBALS',
      // Random plugins/extensions
      'originalCreateNotification',
      'canvas.contentDocument',
      'MyApp_RemoveAllHighlights',
      // Network errors we can't control
      'NetworkError',
      'Failed to fetch',
      // ResizeObserver - safe to ignore
      'ResizeObserver loop limit exceeded',
      'ResizeObserver loop completed with undelivered notifications',
    ],
    
    // Add custom data to all events
    beforeSend(event, _hint) {
      // Don't send errors in development (extra safety)
      if (import.meta.env.DEV) {
        return null
      }
      
      // Add custom context
      if (event.contexts) {
        event.contexts.app = {
          version: '1.0.0-beta',
          theme: localStorage.getItem('symphony-theme') || 'nordic',
        }
      }
      
      return event
    },
  })
}

// Handle Vite CSS preload errors gracefully — don't crash the entire app
window.addEventListener('vite:preloadError', (e) => {
  e.preventDefault()
})

// Styles come as two sheets, each in one request, loaded before first paint:
// the app's, and the kitchen wall's and kids' tablets', which only they fetch.
// On those screens both are asked for here, app first, so the order the rules
// apply in never changes. They are asked for with import() and not linked from
// index.html on purpose: the kitchen wall's browser once ignored a sheet that
// was (2026-10-14).
const onWallOrTablet = /^\/(wall|kid|kiosk|morning|bedtime)/.test(window.location.pathname)
await Promise.all([
  import('./styles/app'),
  onWallOrTablet ? import('./styles/wall') : null,
])

// Apply the cached place theme before first paint so there's no color flash;
// PlaceProvider owns it (and syncs with the DB) once React mounts.
const savedPlace = localStorage.getItem('symphony-place')
if (savedPlace && savedPlace !== 'cabin' &&
    ['urban', 'small-city', 'mountain-town', 'farm'].includes(savedPlace)) {
  document.documentElement.dataset.place = savedPlace
}

// Large text, likewise, before first paint and on every page. It used to be
// applied only by the Settings page's hook, so a reload anywhere else quietly
// dropped it (2026-09-23).
try {
  if (localStorage.getItem('symphony-large-text') === 'true') document.documentElement.classList.add('large-text')
} catch { /* storage unavailable: default size */ }

// First, so these sheets keep their place ahead of styles/app.
import './styles/components'
import { Suspense, lazy } from 'react'
import { isDesktopShell } from './lib/desktop'
import { startRealtimeKeepAlive } from './lib/realtime/keepAlive'
import { GoogleCalendarProvider } from './hooks/useGoogleCalendar'
import { DomainProvider } from './hooks/useDomain'
import { DomainGateProvider } from './components/domain/DomainGate'
import { PlaceProvider } from './hooks/usePlace'
import { Shell } from './shell/Shell'
import { AuthGate } from './components/auth/AuthGate'

// A tab that reloads while a deploy lands can be handed an index.html whose
// chunks are gone (seen 2026-10-15: a blank page until a hard reload). Vite
// reports the failed import; reload once, with the new index, instead of
// leaving the person a white screen. Guarded so it cannot loop.
window.addEventListener('vite:preloadError', (event) => {
  let already = false
  try { already = sessionStorage.getItem('symphony.reloadedForChunk') === '1'; if (!already) sessionStorage.setItem('symphony.reloadedForChunk', '1') } catch { /* no storage */ }
  if (already) return
  event.preventDefault()
  window.location.reload()
})
import { FirstRunGate } from './components/setup/FirstRunGate'
import { EditionGate } from './components/edition/EditionGate'
import { EditionGateIfSignedIn } from './components/edition/EditionGateIfSignedIn'
import { lazyWithRetry, prefetchLazyParts } from './lib/lazyWithRetry'
import { ErrorBoundary } from './components/ErrorBoundary'

// Seen once, or only on their own address.
const Campus = lazyWithRetry(() => import('./components/campus/Campus'))
const OnboardingFlow = lazyWithRetry(() => import('./components/setup/OnboardingFlow').then((m) => ({ default: m.OnboardingFlow })))
const PersonalSetupPage = lazyWithRetry(() => import('./components/setup/PersonalSetupPage').then((m) => ({ default: m.PersonalSetupPage })))
const CalendarCallback = lazyWithRetry(() => import('./pages/CalendarCallback').then((m) => ({ default: m.CalendarCallback })))
const JoinHousehold = lazyWithRetry(() => import('./components/JoinHousehold').then((m) => ({ default: m.JoinHousehold })))
// Quick-capture window for the Mac shell (desktop/): a frameless Tauri window
// loads /capture via the global hotkey. Lazy — browsers never fetch it.
const CapturePage = lazy(() => import('./desktop/CapturePage').then((m) => ({ default: m.CapturePage })))
const QuickAddPage = lazy(() => import('./desktop/QuickAddPage').then((m) => ({ default: m.QuickAddPage })))
// Plan-from-paper phone hand-off: opened from the desktop's QR code.
const PhonePaperPage = lazy(() => import('./components/capture/PhonePaperPage').then((m) => ({ default: m.PhonePaperPage })))
// Dev-only kiosk fixtures for design review and the kiosk overflow audit
// (e2e/kiosk/kiosk-overflow.spec.ts).
const TodaySample = import.meta.env.DEV ? lazy(() => import('./components/today-picture/TodaySample')) : null
const LiveDaySample = import.meta.env.DEV ? lazy(() => import('./components/today-picture/LiveDaySample')) : null
const PersonalSetupSample = import.meta.env.DEV ? lazy(() => import('./components/setup/PersonalSetupSample')) : null
const KidDaySample = import.meta.env.DEV ? lazy(() => import('./components/family/KidDaySample')) : null
const KioskScenePreview = lazy(() => import('./components/wall-v2/activity/KioskScenePreviewRoute'))
const KioskSheetsPreview = lazy(() => import('./components/wall-v2/KioskSheetsPreviewRoute'))
const KidDayPage = lazyWithRetry(() => import('./components/family/KidDayPage').then((m) => ({ default: m.KidDayPage })))
const KidKiosk = lazy(() => Promise.all([import('./components/kids/KidKioskRoute'), import('./styles/wall')]).then(([m]) => m))
const OAuthConsentPage = lazy(() => import('./pages/OAuthConsentPage').then((m) => ({ default: m.OAuthConsentPage })))

// Cutover complete (2026-06): the Shell owns the entire app. App.tsx is retired.
// The Shell MUST be mounted at a root-level splat
// (`/*`), never at exact paths like `/today`. The Shell renders descendant
// <Routes> (ShellRoutes -> TasksApp), and TasksApp matches segment-named child
// routes (`today`, `inbox`, `task/:id`). React Router only passes the remaining
// path to a descendant <Routes> when the parent route ends in `*`; mounting at
// exact `/today` consumes the segment and leaves nothing to match, so Today
// rendered blank. See src/shell/cutoverRouting.test.tsx for the repro + fix.
// Inside the Tauri Mac shell (desktop/), scope the native-feel CSS pass
// (cursors, selection, overscroll — see index.css tail) to the whole document.
if (isDesktopShell()) {
  document.documentElement.classList.add('desktop-shell')
}

// Bring the realtime socket back when it dies. Module scope, not a component:
// it watches the one shared socket for the whole app, so it should not be tied
// to any tree that can unmount. See lib/realtime/keepAlive.ts.
startRealtimeKeepAlive()

// A brand-new account sees the one-screen household setup before the Shell.
const campusScreen = <AuthGate>{({ user, signOut }) =>
  user.is_anonymous ? <Navigate to="/today" replace /> :
    <EditionGate key={user.id} user={user} signOut={signOut}>
      <FirstRunGate user={user}>
        <Suspense fallback={<p role="status">Opening Symphony…</p>}>
          <Campus key={user.id} userId={user.id} />
        </Suspense>
      </FirstRunGate>
    </EditionGate>
}</AuthGate>

const cutoverShell = <AuthGate>{({ user, signOut }) => <EditionGate key={user.id} user={user} signOut={signOut}><FirstRunGate user={user}><Shell /></FirstRunGate></EditionGate>}</AuthGate>

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <PlaceProvider>
      <DomainProvider>
      <DomainGateProvider>
        <BrowserRouter>
          <GoogleCalendarProvider>
            <Routes>
              <Route path="/campus" element={campusScreen} />
              <Route path="/travel" element={campusScreen} />
              <Route path="/setup/you" element={<AuthGate>{({ user, signOut }) => user.is_anonymous ? <Navigate to="/today" replace /> :
                <EditionGate key={user.id} user={user} signOut={signOut}><Suspense fallback={null}><PersonalSetupPage key={user.id} userId={user.id} /></Suspense></EditionGate>}</AuthGate>} />
              <Route path="/getting-started" element={<AuthGate>{({ user, signOut }) => <EditionGate key={user.id} user={user} signOut={signOut}><Suspense fallback={null}><OnboardingFlow key={user.id} user={user} /></Suspense></EditionGate>}</AuthGate>} />
              {/* /, /today, /inbox, /task/:id are served by the Shell via the
                  /* catch-all below (explicit routes here win by specificity). */}
              {/* Claude's sign-in to the hosted connector (supabase/functions/symphony-mcp).
                  AuthGate only: a person mid-setup can still approve, and a
                  signed-out person signs in on this URL and stays here. */}
              <Route path="/oauth/consent" element={<AuthGate>{() => <Suspense fallback={null}><OAuthConsentPage /></Suspense>}</AuthGate>} />
              <Route path="/goals/*" element={cutoverShell} />
              <Route path="/choice/*" element={cutoverShell} />
              {/* /projects retired from the UI (2026-09-02): "Projects" read as
                  GTD jargon and muddied the household-OS pitch. HIDE THE NOUN,
                  KEEP THE DATA — the table, useProjects, types/project.ts and
                  ProjectsList/ProjectView all stay; only the way in goes.
                  Redirected rather than deleted, for the same reason /jobs and
                  /us are: stale bookmarks and the Mac shell's restored route. */}
              <Route path="/projects/*" element={<Navigate to="/today" replace />} />
              <Route path="/routines/*" element={cutoverShell} />
              {/* /meds withheld (the app is not mounted). Redirected
                  rather than simply deleted: unmounting the app alone left the
                  path falling through to the catch-all, which rendered a
                  half-drawn shell with an empty body. A stale bookmark, or the
                  Mac shell restoring its last route, would land there. */}
              <Route path="/meds/*" element={<Navigate to="/today" replace />} />
              <Route path="/contacts/*" element={cutoverShell} />
              <Route path="/family/*" element={cutoverShell} />
              {/* The Michael agent page went with Open Brain (2026-10-10). */}
              <Route path="/agent/*" element={<Navigate to="/today" replace />} />
              {/* The legacy /wall app is deleted; with no app registered the
                  shell rendered chrome around an empty body. Send stale kiosk
                  bookmarks to the current board instead. */}
              <Route path="/wall/*" element={<Navigate to="/wall-v2" replace />} />
              <Route path="/wall-v2/*" element={<EditionGateIfSignedIn><Shell /></EditionGateIfSignedIn>} />
              {/* Dev only: every approved kiosk board with fixed data — no reads,
                  writes or calls — for design review screenshots. */}
              {LiveDaySample && <Route path="/live-day-preview" element={<Suspense fallback={null}><LiveDaySample family={window.location.search.includes('family')} days={window.location.search.includes('weekend') ? 'weekend' : window.location.search.includes('trip') ? 'trip' : undefined} /></Suspense>} />}
              {PersonalSetupSample && <Route path="/setup-preview" element={<Suspense fallback={null}><PersonalSetupSample /></Suspense>} />}
              {KidDaySample && <Route path="/kid-day-preview" element={<Suspense fallback={null}><KidDaySample /></Suspense>} />}
              {TodaySample && <Route path="/today-preview" element={<Suspense fallback={null}><TodaySample /></Suspense>} />}
              {import.meta.env.DEV && <Route path="/kiosk-preview" element={<Suspense fallback={null}><KioskScenePreview /></Suspense>} />}
              {import.meta.env.DEV && <Route path="/kiosk-sheets-preview" element={<Suspense fallback={null}><KioskSheetsPreview /></Suspense>} />}
              {/* A kid's tablet: paired for one kid in Settings → Displays. A
                  grown-up can open /kid/<member id>. */}
              <Route path="/kid" element={<EditionGateIfSignedIn><Suspense fallback={null}><KidKiosk /></Suspense></EditionGateIfSignedIn>} />
              <Route path="/kid/:memberId" element={<EditionGateIfSignedIn><Suspense fallback={null}><KidKiosk /></Suspense></EditionGateIfSignedIn>} />
              {/* The plural is the natural thing to type on a tablet; it
                  opened an empty Today (Scott, 2026-10-27). */}
              <Route path="/kids" element={<Navigate to="/kid" replace />} />
              {/* /jobs and /us retired (pare-down 2026-09-01): the job pipeline
                  moved out of Symphony (the vault owns job search) and the Us
                  surface was axed. Redirect, don't 404 — stale bookmarks and
                  the Mac shell's restored routes may still land here. */}
              <Route path="/jobs/*" element={<Navigate to="/today" replace />} />
              <Route path="/us/*" element={<Navigate to="/today" replace />} />
              {/* /morning and /bedtime retired — KidDayView (opened from the
                  wall board) replaced them. Redirected rather than deleted:
                  the Pi or old bookmarks may still hit these paths, and a
                  404'd kiosk is worse than a redirect. */}
              <Route path="/morning/*" element={<Navigate to="/wall-v2" replace />} />
              <Route path="/bedtime/*" element={<Navigate to="/wall-v2" replace />} />
              <Route path="/meals/*" element={cutoverShell} />
              <Route path="/home/*" element={cutoverShell} />
              <Route path="/settings/*" element={cutoverShell} />
              <Route path="/history/*" element={cutoverShell} />
              <Route path="/lists/*" element={cutoverShell} />
              {/* Kids' day with nothing around it: the iPhone app shows this page
                  inside itself, signed in as whoever is signed in there
                  (apple/…/Views/KidsDay/KidsDayView.swift). */}
              <Route path="/app/kids-day" element={<AuthGate>{({ user, signOut }) => <EditionGate key={user.id} user={user} signOut={signOut}><Suspense fallback={null}><div className="kd-app"><KidDayPage /></div></Suspense></EditionGate>}</AuthGate>} />
              <Route path="/quick-add" element={<Suspense fallback={null}><QuickAddPage /></Suspense>} />
              <Route path="/capture" element={<Suspense fallback={null}><CapturePage /></Suspense>} />
              <Route path="/join/:token" element={<Suspense fallback={null}><JoinHousehold /></Suspense>} />
              <Route
                path="/paper/phone/:id"
                element={<AuthGate>{({ user, signOut }) => <EditionGate key={user.id} user={user} signOut={signOut}><Suspense fallback={null}><PhonePaperPage user={user} /></Suspense></EditionGate>}</AuthGate>}
              />
              <Route path="/calendar-callback" element={<Suspense fallback={null}><CalendarCallback /></Suspense>} />
              {/* The Shell owns the cutover paths (/, /today, /inbox, /task/:id)
                  and any unmatched path. Explicit routes above win by specificity. */}
              <Route path="/*" element={cutoverShell} />
            </Routes>
          </GoogleCalendarProvider>
        </BrowserRouter>
      </DomainGateProvider>
      </DomainProvider>
      </PlaceProvider>
    </ErrorBoundary>
  </StrictMode>,
)

// The page is drawing: now fetch what it did not need to start.
if (Sentry.getClient()) void import('./lib/sentryReplay')
prefetchLazyParts()
