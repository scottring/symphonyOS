// SPECIALS-CLEANUP — takes the kids' specials off the shared Google calendar
// on no-school days (Scott, 2027-01-01), so Fantastical and every other
// calendar app agree with Symphony. pg_cron calls it hourly
// (specials_cleanup()). What goes and what comes back: lib/plan.ts.
//
// It touches one calendar, named by the SPECIALS_CLEANUP_CALENDAR_ID secret.
// No secret, no work: other households' calendars are never read or changed.
// A body of {"dry_run": true} reports the plan and writes nothing.
//
// Auth: the scheduler's service-role key as a bearer token.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { isScheduler } from '../school-feed-check/lib/auth.ts'
import { planCleanup, type RemovedRow } from './lib/plan.ts'
import { fetchGoogleEvents } from '../_shared/calendar-providers/google.ts'
import { readProviderEnv } from '../_shared/calendar-providers/index.ts'
import { ensureFreshAccessToken, type AdminLike } from '../_shared/calendar-providers/tokens.ts'
import { CONNECTION_COLUMNS } from '../_shared/calendar-providers/types.ts'
import { ownerOf, type StoredWriteConnection } from '../_shared/calendar-providers/writeConnection.ts'

const TIMEZONE = 'America/New_York'
const DAYS_AHEAD = 180
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })

export async function handler(req: Request): Promise<Response> {
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!isScheduler(req.headers.get('authorization'), key)) return json({ error: 'unauthorized' }, 401)
  const calendarId = Deno.env.get('SPECIALS_CLEANUP_CALENDAR_ID')
  if (!calendarId) return json({ ok: true, skipped: 'no calendar set' })
  const dryRun = (await req.json().catch(() => ({})))?.dry_run === true

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, key)
    const { data: rows, error: connError } = await supabase.from('calendar_connections').select(CONNECTION_COLUMNS).eq('provider', 'google')
    if (connError) throw new Error(connError.message)
    const connection = ownerOf((rows ?? []) as unknown as StoredWriteConnection[], calendarId)
    if (!connection) throw new Error('no connected account can write the calendar')
    const token = await ensureFreshAccessToken(supabase as unknown as AdminLike, connection, readProviderEnv((n) => Deno.env.get(n)))

    const now = new Date()
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(now)
    let whole = false
    const events = await fetchGoogleEvents(
      token,
      { id: calendarId, summary: 'specials-cleanup', email: calendarId, accessRole: 'writer', primary: false, provider: 'google' },
      connection.user_id,
      { start: now.toISOString(), end: new Date(now.getTime() + DAYS_AHEAD * 86_400_000).toISOString() },
      fetch,
      () => { whole = true },
    )
    const { data: removed, error: removedError } = await supabase.from('specials_removed')
      .select('event_id, day, restored_at').eq('calendar_id', calendarId).gte('day', today)
    if (removedError) throw new Error(removedError.message)

    const plan = planCleanup(events, (removed ?? []) as RemovedRow[], today, whole)
    if (dryRun) return json({ ok: true, dry_run: true, whole, ...plan })

    const call = (eventId: string, init: RequestInit) => fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=none`,
      { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } },
    )
    const failed: string[] = []
    let removedCount = 0
    let restoredCount = 0

    for (const r of plan.remove) {
      // Recorded first: nothing leaves the calendar that can't be put back.
      const { error } = await supabase.from('specials_removed').upsert(
        { calendar_id: calendarId, ...r, removed_at: new Date().toISOString(), restored_at: null },
        { onConflict: 'calendar_id,event_id' },
      )
      if (error) { failed.push(`${r.day}: ${error.message}`); continue }
      const res = await call(r.event_id, { method: 'DELETE' }).catch(() => null)
      if (res && (res.ok || res.status === 410)) {
        removedCount++
        await supabase.from('calendar_events').delete().eq('calendar_id', calendarId).eq('google_event_id', r.event_id)
      } else {
        // Still on the calendar: forget the record so the next run tries again.
        await supabase.from('specials_removed').delete().eq('calendar_id', calendarId).eq('event_id', r.event_id)
        failed.push(`${r.day}: remove ${res?.status ?? 'network'}`)
      }
    }
    for (const r of plan.restore) {
      const res = await call(r.event_id, { method: 'PATCH', body: JSON.stringify({ status: 'confirmed' }) }).catch(() => null)
      // 404 or 410: the series itself is gone, so there is nothing to bring back.
      if (res && (res.ok || res.status === 404 || res.status === 410)) {
        if (res.ok) restoredCount++
        await supabase.from('specials_removed').update({ restored_at: new Date().toISOString() }).eq('calendar_id', calendarId).eq('event_id', r.event_id)
      } else {
        failed.push(`${r.day}: restore ${res?.status ?? 'network'}`)
      }
    }
    if (failed.length) console.error('specials-cleanup:', failed.join('; '))
    return json({ ok: failed.length === 0, removed: removedCount, restored: restoredCount, failed }, failed.length ? 500 : 200)
  } catch (e) {
    console.error('specials-cleanup failed:', e)
    return json({ error: String(e) }, 500)
  }
}

Deno.serve(handler)
