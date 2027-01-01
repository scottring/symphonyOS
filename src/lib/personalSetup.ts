// Symphony made for one person (Scott, 2027-01-01). What they told Symphony
// about themselves, which of the four parts are filled, and whether someone in
// the house asked them to fill it in. Their answers are theirs alone
// (personal_setup is readable only by its owner); a request says only that
// they were asked, and when they finished.
import { supabase } from './supabase'

export const ABOUT_KEYS = ['callMe', 'work', 'family', 'carry', 'protect', 'tone'] as const
export type AboutKey = (typeof ABOUT_KEYS)[number]
export type About = Partial<Record<AboutKey, string>>
export const TONES = [
  { value: 'short', label: 'Short and plain', hint: 'The answer first.' },
  { value: 'warm', label: 'Warm', hint: 'Friendly, still brief.' },
  { value: 'detail', label: 'With the details', hint: 'The reasons too.' },
] as const

export const PARTS = ['about', 'calendar', 'today', 'prep'] as const
export type Part = (typeof PARTS)[number]
export type PartState = 'filled' | 'later' | 'missing'
export type TodayOpensOn = 'everyone' | 'mine'

export interface PersonalSetup {
  about: About
  steps: Partial<Record<Part, 'done' | 'later'>>
  todayView: TodayOpensOn | null
  prepOn: boolean
  asksHiddenAt: string | null
  finishedAt: string | null
}
export const emptySetup = (): PersonalSetup => ({ about: {}, steps: {}, todayView: null, prepOn: false, asksHiddenAt: null, finishedAt: null })

export function setupFromRow(row: Record<string, unknown> | null): PersonalSetup {
  if (!row) return emptySetup()
  const a = (row.about ?? {}) as Record<string, unknown>, s = (row.steps ?? {}) as Record<string, unknown>
  return {
    about: Object.fromEntries(ABOUT_KEYS.flatMap((k) => (typeof a[k] === 'string' && a[k] ? [[k, a[k]]] : []))),
    steps: Object.fromEntries(PARTS.flatMap((p) => (s[p] === 'done' || s[p] === 'later' ? [[p, s[p]]] : []))),
    todayView: row.today_view === 'mine' || row.today_view === 'everyone' ? row.today_view : null,
    prepOn: row.prep_on === true,
    asksHiddenAt: (row.asks_hidden_at as string | null) ?? null,
    finishedAt: (row.finished_at as string | null) ?? null,
  }
}

/** What the person already has from elsewhere. */
export interface Already { calendar: boolean; notes: boolean; prepared: boolean }

/** Each part: filled, put off, or missing. What is really there counts, not
 *  which button was pressed: a calendar that came off is missing again. */
export function partStates(s: PersonalSetup, has: Already): Record<Part, PartState> {
  const or = (filled: boolean, p: Part): PartState => (filled ? 'filled' : s.steps[p] === 'later' ? 'later' : 'missing')
  return {
    about: or(has.notes || (['work', 'family', 'carry', 'protect'] as const).some((k) => !!s.about[k]), 'about'),
    calendar: or(has.calendar, 'calendar'),
    today: or(!!s.todayView, 'today'),
    prep: or(s.prepOn || has.prepared, 'prep'),
  }
}
export const firstGap = (states: Record<Part, PartState>, after?: Part): Part | null =>
  PARTS.slice(after ? PARTS.indexOf(after) + 1 : 0).find((p) => states[p] === 'missing') ?? null

const fail = (error: { message: string } | null) => { if (error) throw new Error(error.message) }

export async function loadPersonalSetup(userId: string): Promise<PersonalSetup> {
  const { data, error } = await supabase.from('personal_setup').select('about, steps, today_view, prep_on, asks_hidden_at, finished_at').eq('user_id', userId).maybeSingle()
  fail(error)
  return setupFromRow(data)
}

export async function savePersonalSetup(userId: string, s: PersonalSetup): Promise<void> {
  const about = Object.fromEntries(Object.entries(s.about).map(([k, v]) => [k, v?.trim()]).filter(([, v]) => v))
  const { error } = await supabase.from('personal_setup').upsert({
    user_id: userId, about, steps: s.steps, today_view: s.todayView, prep_on: s.prepOn,
    asks_hidden_at: s.asksHiddenAt, finished_at: s.finishedAt, updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' })
  fail(error)
}

/** Turning the prep off takes the prepared days away too. */
export async function clearPreps(userId: string): Promise<void> {
  const { error } = await supabase.from('day_preps').delete().eq('user_id', userId)
  fail(error)
}

/** Whether their own notes are here already, and an assistant prepares their day there. */
export async function loadAlready(userId: string, now = new Date()): Promise<Pick<Already, 'notes' | 'prepared'>> {
  const since = new Date(now.getTime() - 3 * 86_400_000).toISOString()
  const own = () => supabase.from('notes').select('id').eq('user_id', userId).eq('source', 'vault')
  const [notes, prepared] = await Promise.all([own().like('vault_path', 'context/%').limit(1), own().like('vault_path', 'daily/%-prep.md').gte('updated_at', since).limit(1)])
  return { notes: !!notes.data?.length, prepared: !!prepared.data?.length }
}

export interface SetupRequest { forUser: string; askedBy: string; askedAt: string; doneAt: string | null }
export async function loadSetupRequests(): Promise<SetupRequest[]> {
  const { data, error } = await supabase.from('setup_requests').select('for_user, asked_by, asked_at, done_at')
  fail(error)
  return (data ?? []).map((r) => ({ forUser: r.for_user, askedBy: r.asked_by, askedAt: r.asked_at, doneAt: r.done_at }))
}
export async function askToSetUp(me: string, forUser: string): Promise<SetupRequest> {
  const row = { for_user: forUser, asked_by: me, asked_at: new Date().toISOString(), done_at: null }
  const { error } = await supabase.from('setup_requests').upsert(row, { onConflict: 'for_user' })
  fail(error)
  return { forUser, askedBy: me, askedAt: row.asked_at, doneAt: null }
}
export async function finishSetupRequest(me: string): Promise<void> {
  const { error } = await supabase.from('setup_requests').update({ done_at: new Date().toISOString() }).eq('for_user', me).is('done_at', null)
  fail(error)
}

/** The request to show this person, if it is still open and not waved away. */
export function openRequest(requests: SetupRequest[], me: string, s: PersonalSetup): SetupRequest | null {
  const mine = requests.find((r) => r.forUser === me && !r.doneAt)
  return mine && !(s.asksHiddenAt && Date.parse(s.asksHiddenAt) >= Date.parse(mine.askedAt)) ? mine : null
}

/** The people filter for what Today opens on. Things nobody has taken stay in
 *  "mine": a task of your own often has no name on it, and hiding it would lose it. */
export const peopleFor = (view: TodayOpensOn, me: string): string[] => (view === 'mine' ? [me, 'unassigned'] : [])

// Google sends the browser away and back. One fixed page to return to, never
// an address read from storage.
const RETURN = 'symphony.setup.calendar'
export const SETUP_PATH = '/setup/you'
export function leaveForCalendar(): void { try { sessionStorage.setItem(RETURN, '1') } catch { /* private mode */ } }
export function takeCalendarReturn(): string | null {
  try { const on = sessionStorage.getItem(RETURN) === '1'; sessionStorage.removeItem(RETURN); return on ? `${SETUP_PATH}?part=calendar` : null } catch { return null }
}
