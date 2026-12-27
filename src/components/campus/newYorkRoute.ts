import { orderedStops, minutes, type Stop, type Trip } from './itinerary'

export const map = (destination: string, mode = 'transit') =>
  'https://www.google.com/maps/dir/?api=1&destination=' +
  encodeURIComponent(destination + ', New York, NY') +
  '&travelmode=' +
  mode

// Only offer a ticket shortcut for an actual Gmail message, never a URL guessed from the title.
const ticketPattern = /\bTickets:[ \t]*(https:\/\/mail\.google\.com\/mail\/\S+)/i
function ticketLink(note: string) {
  const candidate = note.match(ticketPattern)?.[1]
  if (!candidate) return
  const url = new URL(candidate)
  if (
    url.origin === 'https://mail.google.com' &&
    /^\/mail\/(?:u\/(?:\d+\/)?)?$/.test(url.pathname) &&
    (!url.search ||
      (url.searchParams.size === 1 &&
        /^(?:\d+|[^\s@&]+@[^\s@&]+)$/.test(url.searchParams.get('authuser') ?? ''))) &&
    /^#(?:inbox|all)\/(?:[a-f0-9]{16}|FM[a-zA-Z0-9_-]{18,100})$/i.test(url.hash)
  )
    return url.href
}

export function stopDetails(details: string) {
  const tickets = ticketLink(details)
  return { tickets, note: tickets ? details.replace(ticketPattern, '').trim() : details }
}

type Row = {
  time: string
  title: string
  where?: string
  note?: string
  status?: string
  photo?: number
  route?: string
  tickets?: string
  original?: string
  train?: boolean
}

export function stopsForDay(trip: Trip, date: string) {
  return orderedStops(trip, date)
}

// Route suggestions belong only to the stops whose notes actually request them.
// Never create extra calendar events or treat an idea as a booking.
export function dayRows(stops: Stop[]): Row[] {
  const rows: Row[] = []
  for (const { time, title, details } of stops) {
    const tentative = /\btentative\b/i.test(title + ' ' + details)
    const status = tentative ? 'Tentative' : /^Confirmed\b/im.test(details) ? 'Confirmed' : undefined
    const { tickets, note } = stopDetails(details)
    const base = { time, status, tickets }
    if (/\bAMNH\b/i.test(title) && /Hayden Planetarium/i.test(details)) {
      const walk = details.match(/leave the hotel at (\d+:\d\d [AP]M)/i)
      const train = details.match(/Penn Station by (\d+:\d\d [AP]M)/i)
      const doors = details.match(/by (\d+:\d\d [AP]M)\. Doors open at (\d+ [AP]M)/i)
      if (train && /uptown C to 81st/i.test(details)) {
        rows.push({
          time: walk?.[1] ?? train[1],
          title: 'Uptown to the museum',
          train: true,
          note:
            'Head to Penn Station by ' + train[1] + '. Take the uptown C to 81 St–Museum of Natural History.',
          route: map('Rose Center for Earth and Space, W 81st St'),
        })
      }
      const info = details
        .split('\n')[0]
        .replace(/^Confirmed\s*·\s*/i, '')
        .split('·')
        .find((p) => /adult|child/i.test(p))
      rows.push({
        ...base,
        original: note,
        photo: 2,
        title: title.replace(/^AMNH\s*·\s*/i, ''),
        where: 'AMNH · Hayden Planetarium, Floor 1',
        note: [
          doors &&
            'Aim for the Rose Center on W 81st St by ' +
              doors[1] +
              '. Doors open at ' +
              doors[2] +
              '. Allow time for security.',
          info?.trim(),
        ]
          .filter(Boolean)
          .join('\n'),
        route: map('Rose Center for Earth and Space, W 81st St'),
      })
    } else if (
      /Central Park/i.test(title) &&
      /Strawberry Fields/i.test(title) &&
      /Imagine mosaic/i.test(details)
    ) {
      rows.push({
        ...base,
        title,
        note,
        route: map('Strawberry Fields Imagine Mosaic, Central Park', 'walking'),
      })
    } else if (/Empire State Building/i.test(title) && /20 W 34th St/i.test(details)) {
      rows.push({
        ...base,
        photo: 1,
        title: 'Empire State Building',
        status: status ?? (/^Suggested/i.test(details) ? 'Flexible' : undefined),
        where: [title.split('·').length > 1 && title.split('·')[0].trim(), '20 W 34th St']
          .filter(Boolean)
          .join(' · '),
        note: note.replace(/^Suggested\s*·\s*/i, '').replace(' Timing is flexible.', ''),
        route: map('20 W 34th St'),
      })
    } else if (/\bWicked\b/i.test(title) && /Gershwin Theatre/i.test(details)) {
      const [show, guests] = title.replace(/^Tentative\s*·\s*/i, '').split(/ with /i)
      const venue = note.match(/Gershwin Theatre, 222 W 51st St\.?/i)?.[0]
      rows.push({
        ...base,
        photo: 3,
        title: show,
        where: venue?.replace(/\.$/, '').replace(', ', ' · ') ?? 'Gershwin Theatre',
        route: map('Gershwin Theatre, 222 W 51st St'),
        note: [
          guests && guests + '.',
          note
            .replace(venue ?? '', '')
            .replace(/^Confirmed\s*·\s*/i, '')
            .trim(),
        ]
          .filter(Boolean)
          .join(' '),
      })
    } else if (/Circle Line/i.test(title) && /\bPier 83\b/i.test(title + ' ' + details)) {
      rows.push({
        ...base, title,
        note: status === 'Confirmed' ? note.replace(/^Confirmed[ \t]*$/im, '').trim() : note,
        route: map('Circle Line Sightseeing Cruises, Pier 83, W 42nd St'),
      })
    } else rows.push({ ...base, title, note })
  }
  return rows.sort((a, b) => minutes(a.time) - minutes(b.time))
}

export function isNewYork(trip: Trip) {
  return /^(new york( city)?|nyc)$/i.test(trip.title.trim())
}

export function newYorkDate(now = new Date()) {
  return now.toLocaleDateString('sv-SE', { timeZone: 'America/New_York' })
}

// Decide once on entry. Folding the phone or receiving a sync update must
// never interrupt an edit or reopen a guide the traveler has dismissed.
export function preferDayView(
  search: string,
  width = window.innerWidth,
  touch = window.matchMedia?.('(pointer: coarse)').matches,
) {
  const view = new URLSearchParams(search).get('view')
  return view === 'day' || (view !== 'trip' && (width < 768 || (Boolean(touch) && width <= 1024)))
}
