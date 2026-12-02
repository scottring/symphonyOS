import { createClient } from 'npm:@supabase/supabase-js@2'
import { parseAccess, scopesFor } from '../_shared/calendar-providers/scopes.ts'
import { ALLOWED_REDIRECTS, signOAuthState } from '../_shared/oauthState.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } }
    )

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser()
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    let body: { redirectUri?: string; access?: unknown } = {}
    try {
      body = await req.json()
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { redirectUri } = body

    if (typeof redirectUri !== 'string' || !ALLOWED_REDIRECTS.includes(redirectUri)) {
      return new Response(JSON.stringify({ error: 'Start the calendar connection from Symphony’s published app or approved test version.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const clientId = Deno.env.get('GOOGLE_CLIENT_ID')
    if (!clientId) {
      return new Response(JSON.stringify({ error: 'GOOGLE_CLIENT_ID not configured in Edge Function secrets' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Calendar by default; mail only when the person asked for it separately
    // (scopes.ts). Changing the asked-for scopes means reconnecting to re-consent.
    const access = parseAccess(body.access)
    const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET')
    if (!clientSecret) {
      return new Response(JSON.stringify({ error: 'GOOGLE_CLIENT_SECRET not configured in Edge Function secrets' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    // Signed and bound to this person: the callback refuses any other state.
    const state = await signOAuthState(clientSecret, { userId: user.id, provider: 'google', access, redirectUri })
    const transaction = JSON.parse(atob(state))
    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
    const { error: transactionError } = await admin.from('oauth_transactions').insert({
      nonce: transaction.nonce, user_id: user.id, provider: 'google', redirect_uri: redirectUri,
      expires_at: new Date(transaction.expiresAt).toISOString(),
    })
    if (transactionError) throw new Error('Could not start the calendar connection. Please try again.')
    const scopes = scopesFor(access)

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
    authUrl.searchParams.set('client_id', clientId)
    authUrl.searchParams.set('redirect_uri', redirectUri)
    authUrl.searchParams.set('response_type', 'code')
    authUrl.searchParams.set('scope', scopes.join(' '))
    authUrl.searchParams.set('access_type', 'offline')
    // Incremental authorization: the new token keeps every scope this person
    // already granted the app, so a calendar-only re-consent can no longer
    // take Gmail away from an account that had it (2026-11-16).
    authUrl.searchParams.set('include_granted_scopes', 'true')
    // 'select_account' forces Google to show the account chooser instead of
    // silently reusing the browser's signed-in account — essential when a user
    // connected the wrong Google account and needs to switch. 'consent' is kept
    // so we always get a refresh token back.
    authUrl.searchParams.set('prompt', 'select_account consent')
    authUrl.searchParams.set('state', state)

    return new Response(JSON.stringify({ url: authUrl.toString() }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    console.error('Error in google-calendar-auth-url:', error)
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
