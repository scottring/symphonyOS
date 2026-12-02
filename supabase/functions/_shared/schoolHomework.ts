// What the homework planner needs to know about a household: its clock, its
// core roster (who is a child), and the homework and papers already there for
// the dedupe. Read by the 5pm school-digest edge function (service role) and
// by the Symphony MCP's symphony_add_homework (the signed-in person's own
// client, under row-level security). Lifted unchanged from
// school-digest/index.ts postKidsWork, 2026-12-02.
import type { ExistingHomework } from '../school-digest/lib/homework.ts'
import type { Member } from '../extract-email/lib/types.ts'

// deno-lint-ignore no-explicit-any -- both callers pass a supabase client; the chain is untyped here
type Db = { from: (table: string) => any }
interface RosterRow { id: string; name: string; role_label: string | null; is_full_user: boolean | null }

export interface HomeworkContext {
  householdId: string
  timezone: string
  today: { ymd: string; weekday: string }
  /** Core roster, one per name; a child is role 'child', or not a full user when unlabelled. */
  members: Member[]
  /** The household's active members, whose rows the dedupe reads. */
  userIds: string[]
  /** Open homework, and homework and papers finished (done or "Not ours") in the last 30 days. */
  existing: (ExistingHomework & { completed_at?: string | null })[]
}

export function dayIn(now: Date, tz: string): { ymd: string; weekday: string } {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const g = (t: string) => p.find((x) => x.type === t)?.value
  return { ymd: `${g('year')}-${g('month')}-${g('day')}`, weekday: now.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long' }) }
}

/** null when the user has no active household. */
export async function loadHomeworkContext(db: Db, userId: string, now: Date): Promise<HomeworkContext | null> {
  const { data: mine } = await db.from('household_members').select('household_id').eq('user_id', userId).eq('status', 'active').limit(1)
  const householdId: string | undefined = mine?.[0]?.household_id
  if (!householdId) return null
  const { data: hh } = await db.from('households').select('timezone').eq('id', householdId).single()
  const timezone: string = hh?.timezone ?? 'America/New_York'
  const { data: hm, error: hmError } = await db.from('household_members').select('user_id').eq('household_id', householdId).eq('status', 'active')
  if (hmError) throw new Error(`household_members read failed: ${hmError.message}`)
  const userIds = ((hm ?? []) as { user_id: string }[]).map((m) => m.user_id)
  const { data: fm, error: fmError } = await db
    .from('family_members').select('id, name, role_label, member_type, display_order, is_full_user')
    .in('user_id', userIds).eq('member_type', 'core').order('display_order', { ascending: true })
  if (fmError) throw new Error(`family_members read failed: ${fmError.message}`)
  const seen = new Set<string>()
  const members: Member[] = ((fm ?? []) as RosterRow[]).flatMap((m) => {
    const key = m.name.trim().toLowerCase()
    if (seen.has(key)) return []
    seen.add(key)
    const isChild = m.role_label === 'child' ? true : m.role_label === 'parent' ? false : !m.is_full_user
    return [{ id: m.id, name: m.name, isChild }]
  })
  // A paper done Monday must not come back when Tuesday's posts mention it again.
  const since = new Date(now.getTime() - 30 * 86_400_000).toISOString()
  const { data: open, error: openError } = await db
    .from('tasks').select('title, assigned_to, assigned_to_all, category, completed, completed_at')
    .in('user_id', userIds).in('category', ['homework', 'paper'])
    .or(`completed.eq.false,completed_at.gte.${since},dismissed_at.gte.${since}`)
    .limit(500)
  if (openError) throw new Error(`homework read failed: ${openError.message}`)
  return { householdId, timezone, today: dayIn(now, timezone), members, userIds, existing: (open ?? []) as HomeworkContext['existing'] }
}
