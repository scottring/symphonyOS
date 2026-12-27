import { eventDays, type ContextSpan } from './journalSpread'
import type { CalendarEvent } from '@/hooks/useGoogleCalendar'
import type { JournalDay } from './journalDays'
import type { Task } from '@/types/task'
import { localYmd } from '@/lib/cadence/config'
import { supabase } from '@/lib/supabase'
import { agentFunctionName } from '@/lib/agentStream'
import { allowanceMessage, isAllowanceCode } from '@/lib/aiAllowance'
import { minute, suggestion, type Block, type WeekInput } from '../../../supabase/functions/_shared/weekDraft'

export interface Span {
  from: string
  to: string
  title: string
  event?: CalendarEvent
}
export function plannerSpans(spans: ContextSpan[], days: JournalDay[]): Span[] {
  return spans.map(({ event, startCol, endCol }) => ({
    event,
    title: event.title,
    from: days[startCol].key,
    to: days[endCol].key,
  }))
}
export interface Booking {
  date: string
  title: string
  start: number
  end: number
}
const atMinute = (d: Date) => d.getHours() * 60 + d.getMinutes()
export function timeLabel(n: number) {
  return (
    String(Math.floor(n / 60) % 12 || 12) +
    (n % 60 ? ':' + String(n % 60).padStart(2, '0') : '') +
    (n < 720 || n === 1440 ? ' am' : ' pm')
  )
}
export function schedule(days: JournalDay[], list: Task[], spans: Span[], status: string) {
  const visible: string[] = [status]
  const busy: Booking[] = []
  // Week draws long events above the columns and dinner in its own row.
  // Project timed spans onto local days, without treating e.g. a school
  // closure as an appointment lasting 24 hours.
  function includeEvent(event: CalendarEvent, title: string) {
    const range = eventDays(event)
    if (!range || range.allDay) return
    const from = new Date(event.start_time ?? event.startTime ?? '')
    const to = new Date(event.end_time ?? event.endTime ?? '')
    for (const { key: date } of days) {
      if (date < range.first || date > range.last) continue
      const start = date === range.first ? atMinute(from) : 0
      const end = to > from ? (localYmd(to) > date ? 1440 : atMinute(to)) : Math.min(1440, start + 30)
      if (end <= start) continue
      busy.push({ date, title, start, end })
      visible.push([date, timeLabel(start), '–', timeLabel(end), 'event', title].join(' '))
    }
  }
  for (const day of days) {
    const date = day.key
    for (const e of day.entries) {
      if (e.completed || (e.kind === 'routine' && !e.onWeek)) continue
      if (!e.time) {
        visible.push([date, e.kind, e.title].join(' '))
        continue
      }
      const start = atMinute(e.time)
      const end =
        e.end && e.end > e.time
          ? localYmd(e.end) === date
            ? atMinute(e.end)
            : 1440
          : Math.min(1440, start + (e.task?.estimatedDuration || 30))
      visible.push([date, timeLabel(start), '–', timeLabel(end), e.kind, e.title].join(' '))
      busy.push({ date, title: e.title, start, end })
    }
    for (const n of day.notes) visible.push(date + ' all day ' + n.title)
    for (const meal of day.dinners) includeEvent(meal.event, 'Dinner · ' + meal.label)
  }
  for (const s of spans) {
    if (s.event && eventDays(s.event)?.allDay === false) includeEvent(s.event, s.title)
    else visible.push([s.from, 'through', s.to, s.title].join(' '))
  }
  busy.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)
  for (const t of list) if (!t.completed) visible.push('Week list · ' + t.title)
  const rows = visible.slice(0, 179).map((s) => s.slice(0, 260))
  if (rows.length < visible.length) rows.push('Partial list. Additional items omitted.')
  return { visible: rows, busy }
}
export function timeOf(b: Block) {
  return new Date(b.date + 'T' + b.start + ':00')
}
export function conflict(b: Block, draft: Block[], busy: Booking[], now: Date) {
  const date = timeOf(b)
  const start = minute(b.start)
  if (localYmd(date) !== b.date || atMinute(date) !== start) return 'That local time does not exist.'
  if (+date < +now) return 'That time has passed.'
  const overlap = (day: string, a: number, end: number) =>
    day === b.date && start < end && a < start + b.minutes
  const taken = busy.find((x) => overlap(x.date, x.start, x.end))
  if (taken) return 'Overlaps ' + taken.title
  const other = draft.find((x) => x !== b && overlap(x.date, minute(x.start), minute(x.start) + x.minutes))
  return other ? 'Overlaps ' + other.title : ''
}

// Temporary review endpoint. Only Week on the review project's Vercel
// deployment URLs opts in. The server also pins one exact preview origin.
// Neither the hostname nor query parameters supply the request destination.
export function weekFunctionName(origin: string) {
  return /^https:\/\/symphony-rebuild-[a-z0-9]{9}-scottrings-projects\.vercel\.app$/.test(origin)
    ? 'week-draft-preview-1227'
    : agentFunctionName()
}

async function request(owner: string, payload: object, signal: AbortSignal) {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session || session.user.id !== owner) throw new Error('Reopen Week after signing in again.')
  const res = await fetch(import.meta.env.VITE_SUPABASE_URL + '/functions/v1/' + weekFunctionName(window.location.origin), {
    method: 'POST',
    signal,
    headers: {
      Authorization: 'Bearer ' + session.access_token,
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    // Deliberately omit top-level messages. Older edge versions must not run a normal agent turn.
    body: JSON.stringify({ mode: 'week-draft', owner, ...payload }),
  })
  const data = await res.json().catch(() => null)
  if (isAllowanceCode(data?.code)) throw new Error(allowanceMessage(data.code, data.retry_at))
  if (res.status === 401) throw new Error('Sign in again to plan your week.')
  if (res.status === 403) throw new Error('Week planning is unavailable for this account.')
  if (
    payload &&
    'probe' in payload &&
    !res.ok &&
    res.status !== 400 &&
    res.status !== 404 &&
    res.status !== 500
  ) {
    throw new Error('The planner is temporarily unavailable.')
  }
  return { data, ok: res.ok }
}

export async function hasWeekAgent(owner: string, signal: AbortSignal) {
  // No calendar or conversation is included in a capability check.
  const { data, ok } = await request(owner, { probe: true }, signal)
  return ok && data?.planner === 'week-draft-v1'
}
export async function askWeek(owner: string, week: WeekInput, signal: AbortSignal) {
  const { data, ok } = await request(owner, { week }, signal)
  const result = ok && suggestion(data, week.dates)
  if (!result)
    throw new Error('Claude couldn’t return a usable week. Your earlier draft is intact. Try again.')
  return result
}
