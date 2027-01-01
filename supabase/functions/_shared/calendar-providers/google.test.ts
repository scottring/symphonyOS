import { describe, it, expect, vi } from 'vitest'
import { normalizeGoogleCalendar, normalizeGoogleEvent, fetchGoogleCalendars, fetchGoogleEvents } from './google.ts'

const calendar = normalizeGoogleCalendar({
  id: 'scott@example.com',
  summary: 'Scott',
  accessRole: 'owner',
  primary: true,
  backgroundColor: '#16a765',
})

describe('normalizeGoogleCalendar', () => {
  it('keeps the account role and tags the calendar as Google', () => {
    expect(calendar).toMatchObject({
      id: 'scott@example.com',
      summary: 'Scott',
      email: 'scott@example.com',
      accessRole: 'owner',
      primary: true,
      backgroundColor: '#16a765',
      provider: 'google',
    })
  })
})

describe('normalizeGoogleEvent', () => {
  const timed = {
    id: 'g-1',
    summary: 'Dentist',
    description: 'Bring card',
    location: '12 Main St',
    start: { dateTime: '2026-09-10T09:00:00-04:00' },
    end: { dateTime: '2026-09-10T10:00:00-04:00' },
    attendees: [{ email: 'me@x.com', displayName: 'Me', responseStatus: 'accepted', self: true }],
    recurringEventId: 'g-base',
    hangoutLink: 'https://meet.google.com/abc-defg-hij',
  }

  it('preserves the original offset on timed events and the Google id', () => {
    const ev = normalizeGoogleEvent(timed, calendar, 'u1')
    expect(ev).toMatchObject({
      user_id: 'u1',
      google_event_id: 'g-1',
      title: 'Dentist',
      start_time: '2026-09-10T09:00:00-04:00',
      end_time: '2026-09-10T10:00:00-04:00',
      all_day: false,
      location: '12 Main St',
      meeting_url: 'https://meet.google.com/abc-defg-hij',
      calendar_id: 'scott@example.com',
      calendar_name: 'Scott',
      calendar_color: '#16a765',
      recurring_event_id: 'g-base',
      provider: 'google',
    })
    expect(ev.attendees).toEqual([{ email: 'me@x.com', displayName: 'Me', responseStatus: 'accepted', self: true }])
  })

  it('an all-day event sits at noon UTC on its date', () => {
    const ev = normalizeGoogleEvent(
      { ...timed, start: { date: '2026-09-11' }, end: { date: '2026-09-12' }, hangoutLink: undefined },
      calendar,
      'u1',
    )
    expect(ev).toMatchObject({ all_day: true, start_time: '2026-09-11T12:00:00.000Z', end_time: '2026-09-12T12:00:00.000Z' })
  })

  it('prefers hangoutLink, then a video entry point, then a link in the description', () => {
    const viaConference = normalizeGoogleEvent(
      {
        ...timed,
        hangoutLink: undefined,
        conferenceData: { entryPoints: [{ entryPointType: 'video', uri: 'https://zoom.us/j/9' }] },
      },
      calendar,
      'u1',
    )
    expect(viaConference.meeting_url).toBe('https://zoom.us/j/9')

    const viaBody = normalizeGoogleEvent(
      { ...timed, hangoutLink: undefined, description: 'Join https://teams.microsoft.com/l/x.' },
      calendar,
      'u1',
    )
    expect(viaBody.meeting_url).toBe('https://teams.microsoft.com/l/x')
  })
})

describe('Google fetchers', () => {
  it('lists calendars and drops free/busy-only ones', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          items: [
            { id: 'a', summary: 'A', accessRole: 'owner' },
            { id: 'b', summary: 'B', accessRole: 'freeBusyReader' },
          ],
        }),
      ),
    )
    const cals = await fetchGoogleCalendars('tok', fetchImpl as unknown as typeof fetch)
    expect(fetchImpl.mock.calls[0][0]).toBe('https://www.googleapis.com/calendar/v3/users/me/calendarList')
    expect(cals.map((c) => c.id)).toEqual(['a'])
  })

  // Google's consent screen lets a person untick "see your calendar list" and
  // keep "events" (Josh, 2026-10-16). The list then answers 403 and the whole
  // sync used to fail. The events scope still reads the primary calendar.
  it('falls back to the primary calendar, flagged, when the calendar list is not granted', async () => {
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes('/calendarList')
        ? new Response(JSON.stringify({ error: { code: 403, message: 'Request had insufficient authentication scopes.' } }), { status: 403 })
        : new Response(JSON.stringify({ summary: 'josh@example.com', items: [] })),
    )
    const cals = await fetchGoogleCalendars('tok', fetchImpl as unknown as typeof fetch)
    const probe = new URL(fetchImpl.mock.calls[1][0] as string)
    expect(probe.pathname).toBe('/calendar/v3/calendars/primary/events')
    expect(cals).toEqual([
      expect.objectContaining({ id: 'josh@example.com', primary: true, accessRole: 'owner', provider: 'google', calendarListMissing: true }),
    ])
  })

  it('still fails when the primary calendar cannot be read either', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: 403, message: 'Request had insufficient authentication scopes.' } }), { status: 403 }),
    )
    await expect(fetchGoogleCalendars('tok', fetchImpl as unknown as typeof fetch)).rejects.toThrow('insufficient authentication scopes')
  })

  it('does not fall back on other list failures', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: { code: 500, message: 'Backend Error' } }), { status: 500 }))
    await expect(fetchGoogleCalendars('tok', fetchImpl as unknown as typeof fetch)).rejects.toThrow('Backend Error')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('reads a calendar with single events in the range', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ items: [{ id: 'e1', summary: 'X', start: { date: '2026-09-10' }, end: { date: '2026-09-11' } }] })),
    )
    const events = await fetchGoogleEvents(
      'tok',
      calendar,
      'u1',
      { start: '2026-09-10T00:00:00.000Z', end: '2026-09-11T00:00:00.000Z' },
      fetchImpl as unknown as typeof fetch,
    )
    const url = new URL(fetchImpl.mock.calls[0][0] as string)
    expect(url.pathname).toBe('/calendar/v3/calendars/scott%40example.com/events')
    expect(url.searchParams.get('singleEvents')).toBe('true')
    expect(url.searchParams.get('timeMin')).toBe('2026-09-10T00:00:00.000Z')
    expect(events.map((e) => e.google_event_id)).toEqual(['e1'])
  })

  it('follows nextPageToken, so a long range is not cut at one page', async () => {
    const item = (id: string) => ({ id, summary: id, start: { date: '2026-09-10' }, end: { date: '2026-09-11' } })
    const pages: Record<string, unknown> = {
      '': { items: [item('a1'), item('a2')], nextPageToken: 'p2' },
      p2: { items: [item('b1')], nextPageToken: 'p3' },
      p3: { items: [item('c1')] },
    }
    const fetchImpl = vi.fn(async (u: string) => new Response(JSON.stringify(pages[new URL(u).searchParams.get('pageToken') ?? ''])))
    const events = await fetchGoogleEvents('tok', calendar, 'u1', { start: '2026-09-01T00:00:00.000Z', end: '2026-12-01T00:00:00.000Z' }, fetchImpl as unknown as typeof fetch)
    expect(events.map((e) => e.google_event_id)).toEqual(['a1', 'a2', 'b1', 'c1'])
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    const second = new URL(fetchImpl.mock.calls[1][0] as string)
    expect(second.searchParams.get('pageToken')).toBe('p2')
    expect(second.searchParams.get('timeMin')).toBe('2026-09-01T00:00:00.000Z')
  })

  it('stops after ten pages, and says so in the log', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let n = 0
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ items: [{ id: `e${++n}`, summary: 'X', start: { date: '2026-09-10' }, end: { date: '2026-09-11' } }], nextPageToken: `p${n}` })))
    const events = await fetchGoogleEvents('tok', calendar, 'u1', { start: '2026-09-01T00:00:00.000Z', end: '2026-12-01T00:00:00.000Z' }, fetchImpl as unknown as typeof fetch)
    expect(fetchImpl).toHaveBeenCalledTimes(10)
    expect(events).toHaveLength(10)
    expect(warn).toHaveBeenCalledWith('Calendar Scott: stopped after 10 pages')
    warn.mockRestore()
  })

  it('says a calendar was read in full only when it was', async () => {
    const range = { start: '2026-09-01T00:00:00.000Z', end: '2026-12-01T00:00:00.000Z' }
    const go = async (...replies: Response[]) => {
      const whole = vi.fn()
      await fetchGoogleEvents('tok', calendar, 'u1', range, (async () => replies.shift()!) as unknown as typeof fetch, whole)
      return whole.mock.calls.length
    }
    const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })
    expect(await go(reply({ items: [] }))).toBe(1)
    expect(await go(reply({ items: [], nextPageToken: 'p2' }), reply({ items: [] }))).toBe(1)
    expect(await go(reply({ items: [], nextPageToken: 'p2' }), reply({ error: { message: 'busy' } }, 503))).toBe(0)
    expect(await go(reply({}, 500))).toBe(0)
  })

  it('an API error on one calendar yields no events for it, not a thrown request', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Not Found' } }), { status: 404 }))
    const events = await fetchGoogleEvents(
      'tok',
      calendar,
      'u1',
      { start: '2026-09-10T00:00:00.000Z', end: '2026-09-11T00:00:00.000Z' },
      fetchImpl as unknown as typeof fetch,
    )
    expect(events).toEqual([])
  })
})
