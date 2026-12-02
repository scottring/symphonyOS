import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

/**
 * Where Claude (or any app using the hosted connector) asks to act as the
 * signed-in person. Supabase Auth's OAuth 2.1 server sends people here with an
 * authorization_id; Allow or Not now hands them back to the app.
 * Rendered inside AuthGate, so a signed-out person signs in first and stays on
 * this URL.
 */
type View =
  | { kind: 'loading' }
  | { kind: 'message'; text: string }
  | { kind: 'ask'; id: string; client: string; site: string | null; email: string }

const INCOMPLETE = 'This link is incomplete. Start again from Claude.'
const EXPIRED = 'This request has expired. Start again from Claude.'

/** The host an app says it is from, or null. Self-declared, so it's shown
 *  as a hint beside the caution line, never trusted. */
function siteOf(uri: string | undefined): string | null {
  try { return uri ? new URL(uri).hostname || null : null } catch { return null }
}

export function OAuthConsentPage() {
  const [id] = useState(() => new URLSearchParams(window.location.search).get('authorization_id'))
  const [view, setView] = useState<View>(id ? { kind: 'loading' } : { kind: 'message', text: INCOMPLETE })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!id) return
    let live = true
    void supabase.auth.oauth.getAuthorizationDetails(id).then(({ data, error }) => {
      if (!live) return
      if (error || !data) { setView({ kind: 'message', text: EXPIRED }); return }
      if (data.redirect_url) { window.location.assign(data.redirect_url); return }
      setView({ kind: 'ask', id, client: data.client.name || 'An app', site: siteOf(data.client.uri), email: data.user.email })
    })
    return () => { live = false }
  }, [id])

  const decide = async (allow: boolean) => {
    if (view.kind !== 'ask') return
    setBusy(true)
    const opts = { skipBrowserRedirect: true }
    const { data, error } = allow
      ? await supabase.auth.oauth.approveAuthorization(view.id, opts)
      : await supabase.auth.oauth.denyAuthorization(view.id, opts)
    if (error || !data?.redirect_url) { setBusy(false); setView({ kind: 'message', text: EXPIRED }); return }
    window.location.assign(data.redirect_url)
  }

  return (
    <div className="min-h-screen bg-bg-base flex flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-3 mb-8">
          <img src="/symphony-logo.png" alt="" className="w-10 h-10" />
          <span className="font-display text-2xl text-neutral-900">Symphony</span>
        </div>
        <div className="card p-8">
          {view.kind === 'loading' && <p className="text-neutral-500 text-center">Loading…</p>}
          {view.kind === 'message' && <p className="text-neutral-700 text-center">{view.text}</p>}
          {view.kind === 'ask' && (
            <>
              <h1 className="font-display text-xl font-medium text-neutral-800 mb-1">
                {view.client} wants to use Symphony as you
              </h1>
              <p className="text-sm text-neutral-500 mb-4">
                {view.site ? `From ${view.site}` : 'This app did not say which site it is from.'}
              </p>
              <p className="text-neutral-600 mb-3 [overflow-wrap:anywhere]">
                It can read and change what you can see in Symphony: tasks, lists, meals, notes, contacts and choices.
                It signs in as {view.email}, so your Work and Personal items stay yours.
              </p>
              <p className="text-sm text-neutral-700 mb-6">Only allow this if you just connected Symphony from Claude yourself.</p>
              <div className="flex gap-3">
                <button type="button" className="flex-1 btn-primary py-3 rounded-xl" disabled={busy} onClick={() => void decide(true)}>
                  Allow
                </button>
                <button type="button" className="flex-1 btn-secondary py-3 rounded-xl" disabled={busy} onClick={() => void decide(false)}>
                  Not now
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
