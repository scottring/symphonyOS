// SCHOOL-DIGEST — takes a day's worth of school/parent-group transcripts from
// the connectors worker, asks Claude for a short digest, and emails it from
// the user's own Gmail to the household. The email is the product. Two
// things are written to Symphony: the kids' WORK (lib/homework.ts,
// 2026-10-07), homework tasks per child, which the wall draws; and a copy of
// the digest itself (school_digests, 2026-11-03) for More → School digest.
// No notes, events or to-dos.
//
// Auth: shared secret (x-capture-secret), same as capture-to-inbox — the
// caller is the Fly worker, which already holds it.
//
// Body: { user_id, sources: [{label, text}], to?: string[], timezone? }
//   to defaults to the Gmail account's own address.
//
// Gmail send uses the user's Google connection (calendar_connections) with
// the gmail.send scope, same as gmail-send. The From is the user, so the
// digest lands in the primary inbox rather than a promotions tab.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  buildDigestPrompt, parseDigestResponse, renderDigestHtml, renderDigestText, digestDateLabel,
  type DigestSource,
} from './lib/digest.ts'
import { buildHomeworkPrompt, parseHomework, planHomework } from './lib/homework.ts'
import { dayIn, loadHomeworkContext } from '../_shared/schoolHomework.ts'
import { AiUsageError, guardedAiFetchFor } from '../_shared/aiUsage.ts'
import { loadGoogleConnection } from '../_shared/calendar-providers/googleConnection.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-capture-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, 'content-type': 'application/json' } })

async function callClaude(
  prompt: string, apiKey: string, transport: typeof fetch = fetch, model = 'claude-opus-5-5',
): Promise<string> {
  const res = await transport('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model,
      max_tokens: 8000,
      // Effort is an Opus control; other models are called without it.
      ...(model.includes('opus') ? { output_config: { effort: 'medium' } } : {}),
      messages: [{ role: 'user', content: prompt }],
    }),
  })
  if (!res.ok) throw new Error(`Anthropic returned ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const data = await res.json() as { stop_reason?: string; content?: { type: string; text?: string }[] }
  if (data.stop_reason === 'refusal') throw new Error('Anthropic refused the request')
  const text = data.content?.find((b) => b.type === 'text')?.text
  if (typeof text !== 'string') throw new Error('No text in Anthropic response')
  return text
}

// ── Gmail ──────────────────────────────────────────────────────────────

async function refreshAccessToken(
  supabase: ReturnType<typeof createClient>, connectionId: string, refreshToken: string,
): Promise<string> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
      client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  })
  const data = await res.json()
  if (data.error) throw new Error(`Token refresh failed: ${data.error_description || data.error}`)
  await supabase.from('calendar_connections').update({
    access_token: data.access_token,
    token_expires_at: new Date(Date.now() + data.expires_in * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  }).eq('id', connectionId)
  return data.access_token
}

async function gmailAccessToken(supabase: ReturnType<typeof createClient>, userId: string): Promise<string> {
  const { connection: conn, error } = await loadGoogleConnection(supabase, userId, { needs: 'mail' })
  if (error || !conn?.refresh_token) throw new Error('No Google connection with a refresh token for this user')
  const expiresAt = new Date(conn.token_expires_at).getTime()
  if (!conn.access_token || expiresAt - Date.now() < 5 * 60 * 1000) {
    return refreshAccessToken(supabase, conn.id, conn.refresh_token)
  }
  return conn.access_token
}

/** Byte-safe base64 — String.fromCharCode(...bytes) blows the argument
 * limit on a long HTML body. */
function b64(s: string): string {
  let bin = ''
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b)
  return btoa(bin)
}

function base64url(s: string): string {
  return b64(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function encodedWord(s: string): string {
  return /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`
}

function buildMime(p: { from: string; to: string[]; subject: string; text: string; html: string }): string {
  const boundary = `b${crypto.randomUUID().replace(/-/g, '')}`
  return [
    `From: ${p.from}`,
    `To: ${p.to.join(', ')}`,
    `Subject: ${encodedWord(p.subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(p.text),
    `--${boundary}`,
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(p.html),
    `--${boundary}--`,
  ].join('\r\n')
}

async function sendGmail(accessToken: string, mime: string): Promise<string> {
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: base64url(mime) }),
  })
  const data = await res.json()
  if (data.error) throw new Error(`Gmail send failed: ${data.error.message ?? JSON.stringify(data.error)}`)
  return data.id as string
}

// ── The kids' work ─────────────────────────────────────────────────────

/** Today's YYYY-MM-DD and weekday on the household's wall clock. */
const todayIn = (tz: string) => dayIn(new Date(), tz)

/**
 * Pull the children's work out of today's transcripts and write it as
 * homework and papers, per child, skipping what is already there. Runs after the
 * email has gone, and never fails the digest: a bad extraction costs the
 * wall a day, not the family their 5pm email.
 */
// deno-lint-ignore no-explicit-any -- the client is untyped here, as elsewhere in this file
type Db = any

async function postKidsWork(
  supabase: Db, userId: string, sources: DigestSource[], apiKey: string, transport: typeof fetch = fetch,
): Promise<{ written: number; skipped?: string }> {
  // The household, its clock, its roster and the homework already there
  // (_shared/schoolHomework.ts, shared with the Symphony MCP's add_homework).
  const hw = await loadHomeworkContext(supabase, userId, new Date())
  if (!hw) return { written: 0, skipped: 'no household' }
  const { members, today } = hw
  if (!members.some((m) => m.isChild)) return { written: 0, skipped: 'no children in the household' }

  const items = parseHomework(await callClaude(buildHomeworkPrompt(sources, members, today.ymd, today.weekday), apiKey, transport))
  if (items.length === 0) return { written: 0 }

  const rows = planHomework({ items, members, userId, todayYmd: today.ymd, existing: hw.existing })
  if (rows.length === 0) return { written: 0 }
  const { error } = await supabase.from('tasks').insert(rows)
  if (error) throw new Error(`homework insert failed: ${error.message}`)
  return { written: rows.length }
}

// ── Keeping the digest ─────────────────────────────────────────────────

/**
 * Keep the digest that was just emailed (migration 20261103120000), so More →
 * School digest can show it after the email is buried. Never fails the run:
 * the family already has the email.
 */
async function keepDigest(
  supabase: Db, userId: string, row: { digest_date: string; date_label: string; sections: unknown; to_do_count: number },
): Promise<{ kept: boolean; skipped?: string }> {
  const { data: mine, error: hmError } = await supabase.from('household_members').select('household_id')
    .eq('user_id', userId).eq('status', 'active').in('role', ['owner', 'admin', 'member']).limit(1)
  if (hmError) throw new Error(`household read failed: ${hmError.message}`)
  const householdId = mine?.[0]?.household_id
  if (!householdId) return { kept: false, skipped: 'no household' }
  const { error } = await supabase.from('school_digests').insert({ household_id: householdId, user_id: userId, ...row })
  if (error) throw new Error(`digest insert failed: ${error.message}`)
  return { kept: true }
}

// ── Handler ────────────────────────────────────────────────────────────

interface Body {
  user_id?: string
  sources?: DigestSource[]
  to?: string[]
  timezone?: string
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)

  const secret = Deno.env.get('CAPTURE_SHARED_SECRET') ?? ''
  if (!secret || req.headers.get('x-capture-secret') !== secret) return json({ error: 'unauthorized' }, 401)

  let body: Body
  try { body = await req.json() } catch { return json({ error: 'invalid JSON body' }, 400) }
  const userId = body.user_id
  const sources = (body.sources ?? []).filter((s) => s && typeof s.label === 'string' && typeof s.text === 'string' && s.text.trim())
  if (!userId) return json({ error: 'user_id required' }, 400)
  if (sources.length === 0) return json({ ok: true, skipped: 'nothing to digest' })

  const timezone = body.timezone ?? 'America/New_York'
  const dateLabel = digestDateLabel(new Date(), timezone)

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  // Both model calls (digest, then homework) are charged to the user whose
  // transcripts these are: the worker holds a shared secret, not a JWT.
  const paidFetch = guardedAiFetchFor(supabase, userId, 'school-digest')
  try {
    // The mailbox first, Claude second: a Google link without mail access
    // used to fail AFTER the digest was written, and the hourly retries spent
    // the AI allowance on emails that could never go (2026-11-16 to 12-01).
    const accessToken = await gmailAccessToken(supabase, userId)
    const profile = await (await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${accessToken}` },
    })).json()
    if (profile.error) throw new Error(`Gmail profile fetch failed: ${JSON.stringify(profile.error)}`)

    const digest = parseDigestResponse(await callClaude(buildDigestPrompt(sources, dateLabel), Deno.env.get('ANTHROPIC_API_KEY')!, paidFetch))
    if (digest.sections.length === 0) throw new Error('Digest came back empty — not sending')
    const from = profile.emailAddress as string
    const to = (body.to ?? []).filter((t) => typeof t === 'string' && t.includes('@'))
    if (to.length === 0) to.push(from)

    const toDo = digest.sections.reduce((n, s) => n + s.toDo.length, 0)
    const subject = `School digest · ${dateLabel}${toDo ? ` · ${toDo} to do` : ''}`
    const id = await sendGmail(accessToken, buildMime({
      from, to, subject,
      text: renderDigestText(digest, dateLabel),
      html: renderDigestHtml(digest, dateLabel),
    }))
    // Keep it for More → School digest — after the email, never at its cost.
    let kept: { kept: boolean; skipped?: string } | { error: string }
    try {
      kept = await keepDigest(supabase, userId, { digest_date: todayIn(timezone).ymd, date_label: dateLabel, sections: digest.sections, to_do_count: toDo })
    } catch (e) {
      console.error('school-digest: keeping the digest failed:', e)
      kept = { error: String(e) }
    }
    // Trial (2026-10-20): with DIGEST_SHADOW_MODEL set, the same transcripts
    // are digested by that model too and mailed to the sending account only
    // (not DIGEST_TO, which can include the household inbound address),
    // subject-tagged, so the two can be compared on real days. Never writes,
    // never fails the run.
    const shadowModel = Deno.env.get('DIGEST_SHADOW_MODEL')
    if (shadowModel) {
      try {
        const shadow = parseDigestResponse(await callClaude(buildDigestPrompt(sources, dateLabel), Deno.env.get('ANTHROPIC_API_KEY')!, paidFetch, shadowModel))
        const shadowToDo = shadow.sections.reduce((n, s) => n + s.toDo.length, 0)
        await sendGmail(accessToken, buildMime({
          from, to: [from],
          subject: `[${shadowModel}] School digest · ${dateLabel}${shadowToDo ? ` · ${shadowToDo} to do` : ''}`,
          text: renderDigestText(shadow, dateLabel),
          html: renderDigestHtml(shadow, dateLabel),
        }))
      } catch (e) {
        console.error('school-digest: shadow digest failed:', e)
      }
    }
    // The kids' work onto the wall — after the email, and never at its cost.
    let kidsWork: { written: number; skipped?: string; retry_at?: string } | { error: string }
    try {
      kidsWork = await postKidsWork(supabase, userId, sources, Deno.env.get('ANTHROPIC_API_KEY')!, paidFetch)
    } catch (e) {
      if (e instanceof AiUsageError) {
        // The email went; the homework pass was refused by the allowance and
        // is reported as skipped, not done. Tomorrow's digest carries it again.
        kidsWork = { written: 0, skipped: e.code, retry_at: e.retryAt }
      } else {
        console.error('school-digest: kids\' work failed:', e)
        kidsWork = { error: String(e) }
      }
    }
    return json({ ok: true, messageId: id, to, sections: digest.sections.length, toDo, kept, kidsWork })
  } catch (e) {
    // Digest refused: nothing was sent or written; the worker retries later.
    if (e instanceof AiUsageError) return json({ error: e.message, code: e.code, retry_at: e.retryAt }, e.status)
    console.error('school-digest failed:', e)
    return json({ error: String(e) }, 500)
  }
})
