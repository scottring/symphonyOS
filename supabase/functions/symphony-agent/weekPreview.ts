// Temporary, separate Week endpoint. This module is never imported by the live agent.
// Bundle with the approved preview origin. Do not deploy as symphony-agent.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.86.0'
import { serviceBudgetControl } from '../_shared/aiBudget.ts'
import { AiUsageError, guardedAiFetch } from '../_shared/aiUsage.ts'
import { readKnown } from '../_shared/remember.ts'
import { weekInput } from '../_shared/weekDraft.ts'
import { draftWeek } from './weekDraft.ts'

export type WeekPreviewOptions = {
  origin: string
  key: string
  model: string
  client: (authorization: string) => SupabaseClient
  transport?: typeof fetch
}

export async function weekPreview(req: Request, options: WeekPreviewOptions) {
  const origin = req.headers.get('origin')
  if (!origin || origin !== options.origin) return new Response(null, { status: 403 })
  const headers = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  }
  const json = (data: object, status = 200) => Response.json(data, { status, headers })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  const auth = req.headers.get('authorization') ?? ''
  if (!/^Bearer \S+$/i.test(auth)) return json({ error: 'Sign in first' }, 401)
  if (!req.headers.get('content-type')?.startsWith('application/json'))
    return json({ error: 'JSON required' }, 415)
  if (Number(req.headers.get('content-length')) > 512000) return json({ error: 'Too large' }, 413)
  try {
    const body = await req.json().catch(() => null)
    if (body?.mode !== 'week-draft' || body.messages || body.surface || typeof body.owner !== 'string')
      return json({ error: 'Private week drafts only' }, 400)
    const db = options.client(auth)
    const { data, error } = await db.auth.getUser(auth.slice(7))
    if (error || !data.user) return json({ error: 'Sign in again' }, 401)
    const owner = data.user.id
    if (body.owner !== owner) return json({ error: 'Wrong account' }, 403)
    const identity = await db.rpc('my_surface')
    if (identity.error || identity.data !== 'member') return json({ error: 'Private Week only' }, 403)
    if (!options.key) return json({ error: 'No Claude configuration' }, 503)
    const control = await serviceBudgetControl(db, owner)
    if (body.probe === true) return json({ planner: 'week-draft-v1' })
    const input = weekInput(body.week)
    if (!input) return json({ error: 'Invalid week' }, 400)
    const facts = input.useMemory ? await readKnown(db, owner) : ''
    const paidFetch = guardedAiFetch(db, 'symphony-agent', options.transport ?? fetch, undefined, control)
    const model = options.model === 'claude-sonnet-5-5' ? options.model : 'claude-sonnet-4-6'
    const draft = await draftWeek(input, facts, model, options.key, paidFetch)
    return draft ? json(draft) : json({ error: 'Unusable draft' }, 502)
  } catch (e) {
    if (e instanceof AiUsageError) return json({ code: e.code, retry_at: e.retryAt }, e.status)
    return json({ error: 'Week preview unavailable' }, 503)
  }
}
