// plan-helper: looks into a dated trip and holds sourced suggestions; lets the
// person talk to it to correct them. Thin wiring: the caller's JWT becomes an
// RLS client (never the service role for data), then handler.ts does the work.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { serviceBudgetControl } from '../_shared/aiBudget.ts'
import { AiUsageError, guardedAiFetch } from '../_shared/aiUsage.ts'
import { handle } from './handler.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  if (req.method !== 'POST') return json({ ok: false, code: 'bad_request', error: 'POST only' }, 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ ok: false, code: 'unauthorized', error: 'Missing authorization header' }, 401)
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  const url = Deno.env.get('SUPABASE_URL')
  const anon = Deno.env.get('SUPABASE_ANON_KEY')
  if (!apiKey || !url || !anon) return json({ ok: false, code: 'failed', error: 'Server not configured' }, 500)

  const db = createClient(url, anon, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } })
  // getClaims, not getUser (which stalls here). It throws for a bad token.
  let userId: string | undefined
  try {
    const { data, error } = await db.auth.getClaims(authHeader.replace(/^Bearer\s+/i, ''))
    userId = error ? undefined : data?.claims?.sub
  } catch { userId = undefined }
  if (!userId) return json({ ok: false, code: 'unauthorized', error: 'Unauthorized' }, 401)

  // The allowance ledger is charged to this user id, so the guard needs no
  // getUser call; without a ledger every model call is refused.
  const control = await serviceBudgetControl(db, userId).catch(() => null)
  const aiFetch: typeof fetch = control
    ? guardedAiFetch(db, 'plan-helper', fetch, undefined, control)
    : () => Promise.reject(new AiUsageError('unavailable'))

  const body = await req.json().catch(() => null)
  const reply = await handle(body, {
    db, userId, fetch: aiFetch, now: () => new Date(),
    env: { apiKey, model: Deno.env.get('SYMPHONY_AGENT_MODEL') },
  })
  return json(reply.body, reply.status)
})
