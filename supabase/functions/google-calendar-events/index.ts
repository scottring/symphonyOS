// Reads events across EVERY calendar account the user has connected (any
// number of Google and Outlook accounts) and returns them in one merged list. The name
// is historical — the frontend calls this one function for all calendars.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  CONNECTION_COLUMNS,
  fetchEventsAcross,
  openConnections,
  readProviderEnv,
  type CalendarConnectionRow,
} from '../_shared/calendar-providers/index.ts'
import { displayCalendars, displayScope } from '../_shared/calendar-providers/displayScope.ts'
import { eventsToCache, goneFromCalendar, STORED_EVENT_COLUMNS, type CachedEventRow } from '../_shared/calendar-providers/cache.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

serve(async (req) => {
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
      return json({ error: 'Unauthorized' }, 401)
    }

    const { startDate, endDate, domain } = await req.json()

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // A paired kitchen wall: its own sign-in, no account of its own. It gets
    // the household's family calendars and nothing else, whatever it asks for.
    // Nothing is cached, and no account names or errors go back to it.
    if (user.is_anonymous) {
      const scope = await displayScope(supabaseClient as never, supabaseAdmin as never, user.id)
      if (!scope) return json({ error: 'No calendar connection found' }, 404)
      if (scope.calendarIds.size === 0) return json({ events: [], incomplete: false })
      const { data: rows, error } = await supabaseAdmin.from('calendar_connections').select(CONNECTION_COLUMNS).in('user_id', scope.userIds)
      if (error || !rows?.length) return json({ error: 'No calendar connection found' }, 404)
      const opened = await openConnections(supabaseAdmin, rows as CalendarConnectionRow[], readProviderEnv((n) => Deno.env.get(n)))
      const { calendars, incomplete } = displayCalendars(scope, opened)
      const events = await fetchEventsAcross(opened, calendars, user.id, {
        start: new Date(startDate).toISOString(),
        end: new Date(endDate).toISOString(),
      })
      return json({ events: events.map(({ connection_id: _connection, ...event }) => event), incomplete })
    }

    // Every account this user has connected — one row per account.
    const { data: connections, error: connError } = await supabaseAdmin
      .from('calendar_connections')
      .select(CONNECTION_COLUMNS)
      .eq('user_id', user.id)

    if (connError || !connections || connections.length === 0) {
      return json({ error: 'No calendar connection found' }, 404)
    }

    const opened = await openConnections(
      supabaseAdmin,
      connections as CalendarConnectionRow[],
      readProviderEnv((n) => Deno.env.get(n)),
    )

    // Every provider failed: surface it the way the single-provider path
    // always has, so the hook's reconnect handling is unchanged.
    if (opened.calendars.length === 0 && opened.errors.length > 0) {
      const worst = opened.errors.find((e) => e.needsReconnect) ?? opened.errors[0]
      return json(
        { error: worst.message, errorCode: worst.needsReconnect ? 'invalid_grant' : undefined, needsReconnect: worst.needsReconnect, providerErrors: opened.errors },
        401,
      )
    }

    let calendars = opened.calendars

    // Get all of this user's calendar domain mappings
    const { data: allMappings, error: mappingsError } = await supabaseAdmin
      .from('calendar_domain_mappings')
      .select('calendar_id, domain')
      .eq('user_id', user.id)

    if (mappingsError) {
      console.error('Error fetching calendar domain mappings:', mappingsError)
    }

    const hasMappings = allMappings && allMappings.length > 0

    if (domain === 'all') {
      // 'all' = no filtering, show every calendar (used by kiosk/wall view)
      console.log(`Fetching events from all ${calendars.length} calendars (domain: all)`)
    } else if (domain && domain !== 'universal') {
      // Specific domain: only show calendars mapped to this domain
      if (!hasMappings) {
        console.log(`No calendars assigned to domain: ${domain}`)
        return json({ events: [], providerErrors: opened.errors })
      }

      const domainCalendarIds = new Set(
        allMappings.filter(m => m.domain === domain).map(m => m.calendar_id)
      )

      if (domainCalendarIds.size === 0) {
        console.log(`No calendars assigned to domain: ${domain}`)
        return json({ events: [], providerErrors: opened.errors })
      }

      calendars = calendars.filter(c => domainCalendarIds.has(c.id))
      console.log(`Fetching events for domain "${domain}" from ${calendars.length} assigned calendars`)
    } else if (hasMappings) {
      // Universal/unspecified domain BUT user has mappings configured:
      // Only show calendars that have been mapped to ANY domain.
      // This prevents shared calendars (e.g. a partner's work calendar)
      // from leaking into the user's view if they haven't explicitly mapped them.
      const allMappedCalendarIds = new Set(allMappings.map(m => m.calendar_id))
      const mapped = calendars.filter(c => allMappedCalendarIds.has(c.id))
      if (mapped.length === 0) {
        // Safety net: the mappings don't match ANY of this account's calendars
        // (e.g. stale mappings left over from a previously-connected account).
        // Rather than silently return zero events, show everything —
        // a blank "universal" view is never the right answer.
        console.log(`Mappings match no current calendars; falling back to all ${calendars.length} calendars (domain: universal)`)
      } else {
        calendars = mapped
        console.log(`Fetching events from ${calendars.length} mapped calendars (domain: universal)`)
      }
    } else {
      // No mappings at all: show all calendars (first-time / unconfigured user)
      console.log(`Fetching events from all ${calendars.length} calendars (no domain mappings configured)`)
    }

    console.log('Fetching events from calendars:', calendars.map(c => ({ provider: c.provider, id: c.id, summary: c.summary })))

    const read = { start: new Date(startDate).toISOString(), end: new Date(endDate).toISOString(), at: Date.now() }
    const whole = new Set<string>()
    const events = await fetchEventsAcross(opened, calendars, user.id, read, fetch, whole)

    // Cache what is new or changed. `provider` and `connection_id` are not
    // columns there; strip them. Every read used to rewrite every event (cache.ts); a failed read of
    // the cache falls back to writing them all, as before.
    if (events.length > 0) {
      // One row per event id: an event on a calendar shared between two
      // accounts would otherwise reach one upsert twice, which Postgres refuses.
      const seen = new Set<string>()
      const rows = events
        .map(({ provider: _provider, connection_id: _connection, ...row }) => row)
        .filter((row) => !seen.has(row.google_event_id) && seen.add(row.google_event_id))
      const stored: Partial<CachedEventRow>[] = []
      let storedOk = true
      const ids = rows.map((r) => r.google_event_id)
      for (let i = 0; i < ids.length && storedOk; i += 100) {
        const { data, error } = await supabaseAdmin
          .from('calendar_events')
          .select(STORED_EVENT_COLUMNS)
          .eq('user_id', user.id)
          .in('google_event_id', ids.slice(i, i + 100))
        if (error) { storedOk = false; console.error('Failed to read cached events:', error) }
        else stored.push(...((data ?? []) as Partial<CachedEventRow>[]))
      }
      const toWrite = storedOk ? eventsToCache(rows, stored) : rows
      if (toWrite.length > 0) {
        const { error: upsertError } = await supabaseAdmin
          .from('calendar_events')
          .upsert(toWrite, { onConflict: 'user_id,google_event_id' })
        if (upsertError) {
          console.error('Failed to cache events:', upsertError)
        }
      }
    }

    // Forget what was deleted in Google or Outlook. A failure only leaves the
    // old row for the next read.
    if (whole.size > 0) {
      const { data: kept, error: keptError } = await supabaseAdmin
        .from('calendar_events')
        .select('id, google_event_id, calendar_id, start_time, end_time, all_day, updated_at')
        .eq('user_id', user.id)
        .in('calendar_id', [...whole])
        .gte('start_time', read.start)
        .lte('end_time', read.end)
        .limit(1000)
      if (keptError) console.error('Failed to look for deleted events:', keptError)
      const gone = goneFromCalendar(kept ?? [], new Set(events.map((e) => e.google_event_id)), whole, read)
      for (let i = 0; i < gone.length; i += 100) {
        const { error } = await supabaseAdmin.from('calendar_events').delete().eq('user_id', user.id).in('id', gone.slice(i, i + 100))
        if (error) { console.error('Failed to forget deleted events:', error); break }
      }
    }

    // Only the primary calendar is readable (google.ts): say so, so the app
    // can ask for the missing permission instead of looking complete.
    const calendarListMissing = opened.calendars.some((c) => c.calendarListMissing)
    return json({ events, providerErrors: opened.errors, calendarListMissing })
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
  }
})
