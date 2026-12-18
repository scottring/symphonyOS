import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { loadWriteConnection, type StoredWriteConnection } from '../_shared/calendar-providers/writeConnection.ts'
import { readProviderEnv } from '../_shared/calendar-providers/index.ts'
import { ensureFreshAccessToken, TokenRefreshError as ProviderTokenError, type AdminLike } from '../_shared/calendar-providers/tokens.ts'
import { graphCreateEvent, graphUpdateEvent, GraphWriteError } from '../_shared/calendar-providers/microsoftWrite.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Custom error class for token refresh failures
class TokenRefreshError extends Error {
  constructor(message: string, public readonly shouldDisconnect: boolean = false) {
    super(message)
    this.name = 'TokenRefreshError'
  }
}

async function refreshAccessToken(
  supabaseAdmin: ReturnType<typeof createClient>,
  connectionId: string,
  refreshToken: string
): Promise<string> {
  const clientId = Deno.env.get('GOOGLE_CLIENT_ID')
  const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET')

  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId!,
      client_secret: clientSecret!,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  })

  const tokenData = await tokenResponse.json()

  if (tokenData.error) {
    const permanentErrors = ['invalid_grant', 'invalid_client', 'unauthorized_client']
    const shouldDisconnect = permanentErrors.includes(tokenData.error)

    console.error('Token refresh failed:', tokenData.error, tokenData.error_description)

    const message = tokenData.error_description || tokenData.error
    throw new TokenRefreshError(message, shouldDisconnect)
  }

  const expiresAt = new Date(Date.now() + tokenData.expires_in * 1000).toISOString()

  await supabaseAdmin
    .from('calendar_connections')
    .update({
      access_token: tokenData.access_token,
      token_expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    }).eq('id', connectionId)

  return tokenData.access_token
}

/**
 * An Outlook account's write (2026-10-19). Same request, same response shape
 * as the Google path below: errors ride in a 200 body so the client reads them.
 */
async function writeThroughGraph(
  supabaseAdmin: unknown,
  connection: StoredWriteConnection,
  run: (accessToken: string) => Promise<Record<string, unknown>>,
): Promise<Response> {
  const json = (body: unknown) => new Response(JSON.stringify(body), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
  try {
    const accessToken = await ensureFreshAccessToken(supabaseAdmin as unknown as AdminLike, connection, readProviderEnv((n) => Deno.env.get(n)))
    return json(await run(accessToken))
  } catch (err) {
    if (err instanceof ProviderTokenError) {
      return json({ error: err.message, errorCode: 'invalid_grant', needsReconnect: err.shouldDisconnect })
    }
    if (err instanceof GraphWriteError) {
      console.error('Microsoft Graph write error:', err.status, err.message)
      return json({ error: err.message, statusCode: err.status })
    }
    throw err
  }
}

interface CreateEventRequest {
  title: string
  description?: string
  startTime: string  // ISO 8601
  endTime: string    // ISO 8601
  location?: string
  allDay?: boolean
  timeZone?: string  // IANA timezone (e.g., 'America/New_York')
  requestId?: string // Idempotency key to prevent duplicate events
  calendarId?: string // Target calendar ID (defaults to 'primary')
  recurrence?: string[] // RFC 5545 lines ("RRULE:FREQ=WEEKLY;BYDAY=TU,TH") — a series
}

interface UpdateEventRequest {
  eventId: string  // Google Calendar event ID
  title?: string  // New event title (Google `summary`)
  location?: string | null  // null to remove location
  startTime?: string  // ISO 8601 datetime string
  endTime?: string    // ISO 8601 datetime string
  /** All day instead: the first day and Google's end (the day after the last), YYYY-MM-DD. */
  startDate?: string
  endDate?: string
  timeZone?: string   // IANA timezone (e.g., 'America/New_York')
  calendarId?: string  // Calendar ID (defaults to 'primary')
}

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
      return new Response(JSON.stringify({ error: 'Unauthorized', needsReconnect: false }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const body = await req.json()

    // Check if this is an update request (has eventId) or create request (has title)
    const isUpdate = 'eventId' in body

    if (isUpdate) {
      // Handle update request
      const updateBody: UpdateEventRequest = body
      const { eventId, title, location, startTime, endTime, startDate, endDate, timeZone, calendarId = 'primary' } = updateBody

      if (!eventId) {
        return new Response(JSON.stringify({ error: 'Missing required field: eventId' }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const supabaseAdmin = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
      )

      // The account that owns the event's calendar — Google or Outlook.
      const { target, error: connError } = await loadWriteConnection(supabaseAdmin, user.id, { calendarId, eventId })

      if (connError || !target) {
        return new Response(JSON.stringify({ error: 'No calendar connection found', needsReconnect: true }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      const connection = target.connection

      if (connection.provider === 'microsoft') {
        return writeThroughGraph(supabaseAdmin, connection, (token) =>
          graphUpdateEvent(token, eventId, { title, location, startTime, endTime, timeZone }) as Promise<Record<string, unknown>>)
      }

      // Check if token needs refresh
      let accessToken = connection.access_token
      const expiresAt = new Date(connection.token_expires_at)
      const now = new Date()
      const fiveMinutes = 5 * 60 * 1000

      if (expiresAt.getTime() - now.getTime() < fiveMinutes) {
        try {
          accessToken = await refreshAccessToken(supabaseAdmin, connection.id, connection.refresh_token)
        } catch (err) {
          if (err instanceof TokenRefreshError) {
            return new Response(JSON.stringify({
              error: err.message,
              errorCode: 'invalid_grant',
              needsReconnect: err.shouldDisconnect,
            }), {
              status: 200,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            })
          }
          throw err
        }
      }

      // Build the patch body conditionally — only include fields that were provided
      const updatePatchBody: Record<string, unknown> = {}
      if (title !== undefined && title.trim() !== '') {
        updatePatchBody.summary = title.trim()
      }
      if (location !== undefined) {
        updatePatchBody.location = location === null ? '' : location
      }
      // An event switching between all day and timed must clear the other field.
      const DAY = /^\d{4}-\d{2}-\d{2}$/
      if (startDate && endDate && DAY.test(startDate) && DAY.test(endDate)) {
        updatePatchBody.start = { date: startDate, dateTime: null }
        updatePatchBody.end = { date: endDate, dateTime: null }
      } else {
        if (startTime) {
          updatePatchBody.start = { dateTime: startTime, timeZone: timeZone ?? 'UTC', date: null }
        }
        if (endTime) {
          updatePatchBody.end = { dateTime: endTime, timeZone: timeZone ?? 'UTC', date: null }
        }
      }

      if (Object.keys(updatePatchBody).length === 0) {
        return new Response(JSON.stringify({ error: 'No fields to update' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      // The calendar the event lives on, as resolved above ('primary' when unknown).
      const targetCalendarId = target.calendarId
      const apiUrl = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(targetCalendarId)}/events/${encodeURIComponent(eventId)}`

      console.log('Updating Google Calendar event:', {
        calendarId: targetCalendarId,
        eventId,
        location: updatePatchBody.location,
        startTime,
        endTime,
        apiUrl,
      })

      const updateResponse = await fetch(apiUrl, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updatePatchBody),
      })

      if (!updateResponse.ok) {
        const errorText = await updateResponse.text()
        console.error('Google Calendar API error:', updateResponse.status, errorText)
        
        let errorMessage = 'Failed to update event'
        try {
          const errorData = JSON.parse(errorText)
          errorMessage = errorData.error?.message || errorMessage
        } catch (e) {
          // If can't parse JSON, use raw text if available
          if (errorText) {
            errorMessage = errorText.length > 200 ? errorText.substring(0, 200) + '...' : errorText
          }
        }
        
        // Return 200 with error in body so client can read it, or return appropriate status
        return new Response(JSON.stringify({ 
          error: errorMessage,
          statusCode: updateResponse.status 
        }), {
          status: 200, // Return 200 so Supabase client doesn't throw FunctionsHttpError
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const updateData = await updateResponse.json()
      return new Response(JSON.stringify({
        eventId: updateData.id,
        location: updateData.location || null,
        htmlLink: updateData.htmlLink,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Handle create request
    const createBody: CreateEventRequest = body
    const { title, description, startTime, endTime, location, allDay, timeZone, requestId, calendarId, recurrence } = createBody

    if (!title || !startTime || !endTime) {
      return new Response(JSON.stringify({ error: 'Missing required fields: title, startTime, endTime' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Target calendar: explicit request > the user's default write calendar
    // ("Create events on", calendar_connections.calendar_id of the home
    // account) > that account's own. The account is the one that owns it.
    const { target, error: connError } = await loadWriteConnection(supabaseAdmin, user.id, { calendarId, create: true })

    if (connError || !target) {
      return new Response(JSON.stringify({ error: 'No calendar connection found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    const connection = target.connection
    const targetCreateCalendarId = target.calendarId

    if (connection.provider === 'microsoft') {
      return writeThroughGraph(supabaseAdmin, connection, (token) =>
        graphCreateEvent(token, {
          calendarId: targetCreateCalendarId, title, description, startTime, endTime, location, allDay, timeZone, requestId, recurrence,
        }) as Promise<Record<string, unknown>>)
    }

    // Check if token needs refresh
    let accessToken = connection.access_token
    const expiresAt = new Date(connection.token_expires_at)
    const now = new Date()
    const fiveMinutes = 5 * 60 * 1000

    if (expiresAt.getTime() - now.getTime() < fiveMinutes) {
      try {
        accessToken = await refreshAccessToken(supabaseAdmin, connection.id, connection.refresh_token)
      } catch (err) {
        if (err instanceof TokenRefreshError) {
          return new Response(JSON.stringify({
            error: err.message,
            errorCode: 'invalid_grant',
            needsReconnect: err.shouldDisconnect,
          }), {
            status: 401,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          })
        }
        throw err
      }
    }

    // Build Google Calendar API request body
    interface GoogleEventBody {
      summary: string
      description?: string
      location?: string
      start: { dateTime?: string; date?: string; timeZone?: string }
      end: { dateTime?: string; date?: string; timeZone?: string }
      recurrence?: string[]
    }

    const eventBody: GoogleEventBody = {
      summary: title,
      start: {},
      end: {},
    }

    if (description) {
      eventBody.description = description
    }

    if (location) {
      eventBody.location = location
    }

    // A recurring series: RFC 5545 lines, passed through as Google takes them.
    // Only the four line kinds Google accepts; anything else is a client bug.
    if (Array.isArray(recurrence) && recurrence.length > 0) {
      const lines = recurrence.filter(
        (line): line is string => typeof line === 'string' && /^(RRULE|EXRULE|RDATE|EXDATE):/.test(line),
      )
      if (lines.length !== recurrence.length) {
        return new Response(JSON.stringify({ error: 'recurrence lines must start with RRULE:, EXRULE:, RDATE:, or EXDATE:' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      eventBody.recurrence = lines
    }

    // Use provided timezone or default to America/New_York
    const eventTimeZone = timeZone || 'America/New_York'

    if (allDay) {
      // For all-day events, use date format (YYYY-MM-DD)
      // Extract just the date part from ISO string
      const startDate = startTime.split('T')[0]
      const endDate = endTime.split('T')[0]

      // Google requires end date to be the day AFTER the last day of the event
      // For a single all-day event, end should be the next day
      const endDateObj = new Date(endDate)
      endDateObj.setDate(endDateObj.getDate() + 1)
      const adjustedEndDate = endDateObj.toISOString().split('T')[0]

      eventBody.start = { date: startDate }
      eventBody.end = { date: adjustedEndDate }
    } else {
      // For timed events, use dateTime format with timezone
      eventBody.start = { dateTime: startTime, timeZone: eventTimeZone }
      eventBody.end = { dateTime: endTime, timeZone: eventTimeZone }
    }

    // Build the URL with optional idempotency key
    const createUrl = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(targetCreateCalendarId)}/events`)

    // Google Calendar uses conferenceDataVersion for some features, but for idempotency
    // we can use a custom approach: check if event with same requestId exists
    // However, Google doesn't have native idempotency - we'll generate a unique event ID
    // Note: Google's recommended approach is to use the 'id' field in the request body
    // to provide a custom event ID that can be used for idempotency

    // If requestId provided, use it as a deterministic event ID
    // Google event IDs must be 5-1024 chars, lowercase letters, digits, or special chars
    interface GoogleEventBodyWithId extends GoogleEventBody {
      id?: string
    }
    const eventBodyWithId: GoogleEventBodyWithId = { ...eventBody }

    if (requestId) {
      // Convert requestId to a valid Google Calendar event ID format
      // Must be lowercase alphanumeric, 5-1024 characters
      const sanitizedId = requestId
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 1024)

      if (sanitizedId.length >= 5) {
        eventBodyWithId.id = sanitizedId
      }
    }

    // Create the event
    const createResponse = await fetch(
      createUrl.toString(),
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(eventBodyWithId),
      }
    )

    const createData = await createResponse.json()

    if (createData.error) {
      // Handle duplicate event ID (idempotency case)
      // If the event already exists with this ID, return success with the existing event
      if (createResponse.status === 409 && eventBodyWithId.id) {
        console.log('Event with this ID already exists, fetching existing event:', eventBodyWithId.id)

        // Fetch the existing event
        const getResponse = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(targetCreateCalendarId)}/events/${eventBodyWithId.id}`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        )

        if (getResponse.ok) {
          const existingEvent = await getResponse.json()
          return new Response(JSON.stringify({
            eventId: existingEvent.id,
            htmlLink: existingEvent.htmlLink,
            duplicate: true,
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          })
        }
      }

      console.error('Google Calendar API error:', createData.error)
      return new Response(JSON.stringify({ error: createData.error.message }), {
        status: createResponse.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    console.log('Event created successfully:', createData.id)

    return new Response(JSON.stringify({
      eventId: createData.id,
      htmlLink: createData.htmlLink,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    console.error('Error in google-calendar-create-event:', error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
