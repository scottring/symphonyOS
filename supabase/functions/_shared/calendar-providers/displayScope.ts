/**
 * What a paired kitchen wall may read.
 *
 * A display signs in as itself and has no calendar account, so its reads go
 * through the accounts of the household's adults, and only for calendars the
 * household has mapped to Family and to nothing else
 * (household_family_calendar_ids). Work and personal calendars never pass,
 * whatever domain the request asks for.
 */
import type { NormalizedCalendar } from './types.ts'

type Answer = { data: unknown; error: unknown }
interface Filter extends PromiseLike<Answer> {
  eq(column: string, value: unknown): Filter
  is(column: string, value: null): Filter
  in(column: string, values: string[]): Filter
  maybeSingle(): PromiseLike<Answer>
}
interface Admin { from(table: string): { select(columns: string): Filter } }
interface Caller { rpc(name: string): PromiseLike<Answer> }

export interface DisplayScope { userIds: string[]; calendarIds: Set<string> }

/** Null when the caller is not a live kitchen wall: not paired, revoked, or a
 *  kid's own tablet. A failed lookup throws, so it never reads as "no events". */
export async function displayScope(caller: Caller, admin: Admin, userId: string): Promise<DisplayScope | null> {
  const display = await admin.from('household_displays').select('household_id, family_member_id').eq('user_id', userId).is('revoked_at', null).maybeSingle()
  if (display.error) throw new Error('Could not check this display')
  const row = display.data as { household_id: string; family_member_id: string | null } | null
  if (!row || row.family_member_id) return null

  const [adults, ids] = await Promise.all([
    admin.from('household_members').select('user_id').eq('household_id', row.household_id).eq('status', 'active').in('role', ['owner', 'admin', 'member']),
    // As the display, so the database decides what its household shares.
    caller.rpc('household_family_calendar_ids'),
  ])
  if (adults.error || ids.error) throw new Error('Could not read the household’s calendars')
  return {
    userIds: ((adults.data ?? []) as { user_id: string }[]).map((m) => m.user_id),
    calendarIds: new Set(((ids.data ?? []) as unknown[])
      .map((r) => (typeof r === 'string' ? r : (r as { household_family_calendar_ids?: unknown } | null)?.household_family_calendar_ids))
      .filter((id): id is string => typeof id === 'string' && id !== '')),
  }
}

/** The family calendars among those the accounts opened, and whether an
 *  account that failed left one of them unread. */
export function displayCalendars(scope: DisplayScope, opened: { calendars: NormalizedCalendar[]; errors: unknown[] }) {
  const calendars = opened.calendars.filter((c) => scope.calendarIds.has(c.id))
  const found = new Set(calendars.map((c) => c.id))
  return { calendars, incomplete: opened.errors.length > 0 && [...scope.calendarIds].some((id) => !found.has(id)) }
}
