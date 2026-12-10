// Repeating items for the Claude connector (Scott, 2026-12-10: "nothing
// recurring dropped"). Before these tools, Claude could only make one-off
// tasks, so weekly skating went in one Tuesday at a time and slipped.
//
// A repeating item is a routine (one row, one rule); each day it comes up is
// its own occurrence in actionable_instances, so finishing or skipping one
// day never touches the next. The app's in-house assistant writes routines
// the same way (symphony-agent/index.ts symphony_create_routine); the rule
// shapes come from ../repeatRule.ts. Everything runs on ctx.db, the
// signed-in person's own client: row-level security decides what they may
// read and write.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { dayKey, describePattern, isYmd, nextOccurrences, occursOn, toPattern, type RepeatInput, type StoredPattern } from '../repeatRule.ts'
import { localToday } from '../schedule.ts'
import type { ToolContext } from './register.ts'

export const ROUTINE_TOOL_NAMES = [
  'symphony_create_routine',
  'symphony_add_routine_steps',
  'symphony_list_routines',
  'symphony_update_routine',
  'symphony_mark_routine_day',
] as const

const ok = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] })
const fail = (message: string) => ({ content: [{ type: 'text' as const, text: `Error: ${message}` }], isError: true })

const ROUTINE_COLUMNS = 'id, name, description, context, recurrence_pattern, time_of_day, assigned_to, assigned_to_all, location, visibility, paused_until, show_on_timeline, show_on_week, show_on_kiosk, own_tablet_only, keep_until_done, parent_routine_id, step_order'

export type RoutineRow = {
  id: string
  name: string
  description?: string | null
  context?: string | null
  recurrence_pattern: StoredPattern | null
  time_of_day?: string | null
  assigned_to?: string | null
  assigned_to_all?: string[] | null
  location?: string | null
  visibility?: string | null
  paused_until?: string | null
  show_on_timeline?: boolean | null
  show_on_week?: boolean | null
  show_on_kiosk?: boolean | null
  own_tablet_only?: boolean | null
  keep_until_done?: boolean | null
  parent_routine_id?: string | null
  step_order?: number | null
}

const repeatSchema = z.object({
  frequency: z.enum(['daily', 'weekdays', 'weekly', 'monthly']).describe('daily; weekdays (Mon–Fri); weekly (on `days`); monthly (on `day_of_month`)'),
  days: z.array(z.string()).optional().describe('Weekly: which days, e.g. ["tue"] or ["mon","thu"]. Defaults to the start day\'s weekday.'),
  day_of_month: z.number().int().min(1).max(31).optional().describe('Monthly: day of the month. 29–31 fall on the last day in shorter months. Defaults to the start date\'s day.'),
  every: z.number().int().min(1).max(52).optional().describe('Daily or weekly only: every N days or weeks (2 = every other). Default 1.'),
  starts_on: z.string().optional().describe('First day it can come up, YYYY-MM-DD. Default today. Use a past date for a series already under way.'),
  ends_on: z.string().optional().describe('Last day it can come up, YYYY-MM-DD, inclusive. Leave out (and leave out times) to repeat with no end.'),
  times: z.number().int().min(1).max(500).optional().describe('Stop after this many occurrences, counted from starts_on (e.g. 5 lessons). Use this or ends_on, not both.'),
})

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** "4:30 PM" → "16:30", "16:30" → "16:30", anything else → null. */
export function toClock(s: string): string | null {
  const t = s.trim().toLowerCase()
  if (TIME.test(t)) return t
  const m = t.match(/^(\d{1,2})(?::([0-5]\d))?\s*(am|pm)$/)
  if (!m) return null
  let h = Number(m[1])
  if (h < 1 || h > 12) return null
  if (m[3] === 'pm' && h !== 12) h += 12
  if (m[3] === 'am' && h === 12) h = 0
  return `${String(h).padStart(2, '0')}:${m[2] ?? '00'}`
}

// A routine with steps is a checklist (the app calls it a collection): the
// kids' tablets show it as one list while it is on, from half an hour before
// its time. Steps (2026-12-10) are routines whose parent_routine_id is the
// checklist, ordered by step_order, the same rows the app's "Add a step"
// writes. A step comes up whenever its checklist does, or only on `days`.
const stepSchema = z.object({
  name: z.string().min(1).describe('The step, e.g. "Brush teeth"'),
  time: z.string().optional().describe('Its own time, HH:MM or "7:10 AM". Leave out to follow the checklist\'s time.'),
  days: z.array(z.string()).optional().describe('Only on these weekdays, e.g. ["tue","thu","sat"] for a shower-night step. Leave out for every day the checklist comes up.'),
  assigned_to_all: z.array(z.string()).optional().describe('Who does this step, when not everyone on the checklist (e.g. one kid\'s own step). Default: the checklist\'s people.'),
  own_tablet_only: z.boolean().optional().describe('true: only on the tablets of this step\'s own people, never the kitchen kiosk or anyone else\'s tablet. For one person\'s private step.'),
  notes: z.string().optional(),
})
export type StepInput = z.infer<typeof stepSchema>

/** The step rows to insert under `parent`, or the first thing wrong with them. */
export function stepRows(
  parent: Pick<RoutineRow, 'id' | 'context' | 'assigned_to' | 'assigned_to_all'>,
  steps: StepInput[],
  firstOrder: number,
  userId: string,
  self: string | null,
): { rows: Record<string, unknown>[] } | { error: string } {
  const rows: Record<string, unknown>[] = []
  for (const [i, st] of steps.entries()) {
    const row: Record<string, unknown> = {
      user_id: userId,
      name: st.name.trim(),
      parent_routine_id: parent.id,
      step_order: firstOrder + i,
      visibility: 'active',
      // The app's own default for a step: no days of its own, so it follows
      // the checklist (src/lib/today/stepSchedule.ts).
      recurrence_pattern: { type: 'daily' },
    }
    if (st.days?.length) {
      const keys = new Set<string>()
      for (const d of st.days) {
        const k = dayKey(d)
        if (!k) return { error: `step "${st.name}": "${d}" is not a day of the week` }
        keys.add(k)
      }
      row.recurrence_pattern = { type: 'weekly', days: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].filter((k) => keys.has(k)) }
    }
    if (st.time) {
      const t = toClock(st.time)
      if (!t) return { error: `step "${st.name}": time must be HH:MM (24-hour) or like "7:10 AM"` }
      row.time_of_day = `${t}:00`
    }
    if (st.notes) row.description = st.notes
    if (st.own_tablet_only) row.own_tablet_only = true
    if (parent.context) row.context = parent.context
    const all = st.assigned_to_all?.length ? st.assigned_to_all : parent.assigned_to_all ?? (parent.assigned_to ? [parent.assigned_to] : null)
    if (all?.length) { row.assigned_to = all[0]; row.assigned_to_all = all }
    row.scope = scopeFor(parent.context, all ?? [], self)
    rows.push(row)
  }
  return { rows }
}

// Mirror of src/lib/scope.ts (scopeForDomain + memberForAuthUser): scope is
// derived from what the row IS and who does it, never chosen. Routines RLS
// reads scope alone, so a family routine left 'individual' is invisible to
// the rest of the household and the kitchen kiosk.
function scopeFor(context: string | null | undefined, assignees: (string | null | undefined)[], self: string | null): 'individual' | 'couple' | 'compound' {
  if (context === 'family') return 'compound'
  return assignees.some((a) => a && a !== self) ? 'couple' : 'individual'
}

type Member = { id: string; user_id?: string | null; auth_user_id?: string | null }
function memberForAuthUser(members: Member[], authUserId: string): Member | undefined {
  return members.find((m) => m.auth_user_id === authUserId)
    ?? members.find((m) => m.user_id === authUserId && !m.auth_user_id)
}

function shape(r: RoutineRow, today: string) {
  const p = r.recurrence_pattern
  const next = p ? nextOccurrences(p, today, 3) : []
  const ended = typeof p?.end_date === 'string' && p.end_date.slice(0, 10) < today
  return {
    id: r.id,
    name: r.name,
    repeats: describePattern(p),
    ...(r.time_of_day ? { time: r.time_of_day.slice(0, 5) } : {}),
    ...(next.length ? { next } : {}),
    ...(ended ? { ended: true } : {}),
    ...(r.visibility && r.visibility !== 'active' ? { resting: true, ...(r.paused_until ? { resting_until: r.paused_until.slice(0, 10) } : {}) } : {}),
    context: r.context ?? null,
    assigned_to_all: r.assigned_to_all ?? (r.assigned_to ? [r.assigned_to] : []),
    ...(r.location ? { location: r.location } : {}),
    ...(r.description ? { notes: r.description } : {}),
    ...(r.parent_routine_id ? { step_of: r.parent_routine_id, ...(r.step_order != null ? { step_order: r.step_order } : {}) } : {}),
    ...(r.own_tablet_only ? { own_tablet_only: true } : {}),
    rule: p,
  }
}

/** A step as the person would say it: its name, order, own time and days. */
function stepShape(r: RoutineRow) {
  const p = r.recurrence_pattern
  return {
    id: r.id,
    name: r.name,
    ...(r.step_order != null ? { step_order: r.step_order } : {}),
    ...(r.time_of_day ? { time: r.time_of_day.slice(0, 5) } : {}),
    ...(p?.type === 'weekly' && Array.isArray(p.days) && p.days.length < 7 ? { only_on: p.days } : {}),
    assigned_to_all: r.assigned_to_all ?? (r.assigned_to ? [r.assigned_to] : []),
    ...(r.own_tablet_only ? { own_tablet_only: true } : {}),
  }
}

/**
 * The routines that come up on `day`, each with that day's status, from rows
 * already read (or all of them). Steps of a collection and resting routines
 * are left out, as on Today. Rules this module can't work out go to `unknown`.
 */
export async function routinesDueOn(
  db: ToolContext['db'],
  day: string,
  rows?: RoutineRow[],
): Promise<{ due: (RoutineRow & { status: string })[]; unknown: RoutineRow[] } | { error: string }> {
  if (!rows) {
    const { data, error } = await db.from('routines').select(ROUTINE_COLUMNS).order('name').limit(200)
    if (error) return { error: error.message }
    rows = (data ?? []) as RoutineRow[]
  }
  const restingOn = (r: RoutineRow) => r.visibility !== 'active' && (!r.paused_until || r.paused_until.slice(0, 10) > day)
  const due: RoutineRow[] = []
  const unknown: RoutineRow[] = []
  for (const r of rows) {
    if (r.parent_routine_id || restingOn(r)) continue
    const hit = occursOn(r.recurrence_pattern, day)
    if (hit === true) due.push(r)
    else if (hit === null) unknown.push(r)
  }
  const status = new Map<string, string>()
  if (due.length) {
    const { data, error } = await db.from('actionable_instances')
      .select('entity_id, status')
      .eq('entity_type', 'routine').eq('date', day).in('entity_id', due.map((r) => r.id))
    if (error) return { error: error.message }
    for (const i of (data ?? []) as { entity_id: string; status: string }[]) status.set(i.entity_id, i.status)
  }
  return { due: due.map((r) => ({ ...r, status: status.get(r.id) ?? 'pending' })), unknown }
}

export function registerRoutineTools(server: McpServer, ctx: ToolContext): void {
  const db = ctx.db
  const userId = ctx.userId
  const now = ctx.now ?? (() => new Date())

  async function selfMemberId(): Promise<string | null> {
    const { data } = await db.from('family_members').select('id, user_id, auth_user_id')
    return memberForAuthUser((data ?? []) as Member[], userId)?.id ?? null
  }

  server.tool(
    'symphony_create_routine',
    `Create something that REPEATS in Symphony: a weekly lesson, a chore, a bill, a pickup. Use this instead of creating one task per date.

  Each day it comes up shows on its own on Today and on the kitchen kiosk; ticking one day off (symphony_mark_routine_day) never ends the series.
  Examples:
    - Skating every Tuesday 4:30, five sessions from Dec 1: repeat {frequency:"weekly", days:["tue"], starts_on:"2026-12-01", times:5}, time "16:30"
    - Trash out every weekday: repeat {frequency:"weekdays"}
    - Pay the water bill on the 15th: repeat {frequency:"monthly", day_of_month:15}, keep_until_done true
    - A kid's school-day morning as one checklist: repeat {frequency:"weekdays"}, time "6:45", context "family", assigned_to_all [kid], steps [{name:"Get dressed"}, {name:"Breakfast", time:"7:00"}, ...]
    - A step only on some nights: {name:"Shower", days:["tue","thu","sat"]}
  Check symphony_list_routines first so you don't make a second copy. Say the returned "repeats" line back to the person.`,
    {
      name: z.string().min(1).describe('What it is, e.g. "Ice skating"'),
      repeat: repeatSchema,
      time: z.string().optional().describe('Time of day, HH:MM 24-hour or "4:30 PM". Leave out for any time that day.'),
      notes: z.string().optional().describe('Details shown when it is opened'),
      context: z.enum(['work', 'family', 'personal']).optional().describe('Life domain. family shares it with the household and the kitchen kiosk.'),
      assigned_to: z.string().optional().describe('UUID of the household member who does it (symphony_list_household_members)'),
      assigned_to_all: z.array(z.string()).optional().describe('Every household member who does it, when more than one'),
      location: z.string().optional().describe('Where it happens'),
      show_on_week: z.boolean().optional().describe('Also show it on the Week page\'s grid of days (the app\'s default is off)'),
      show_on_kiosk: z.boolean().optional().describe('false keeps it off the kitchen kiosk and kids\' tablets (default on)'),
      own_tablet_only: z.boolean().optional().describe('true keeps it off the kitchen kiosk and shows it only on the tablets of the people it is assigned to. For one person\'s private things (default false).'),
      keep_until_done: z.boolean().optional().describe('A missed day stays on Today until ticked off or skipped. For infrequent, important things like a monthly bill.'),
      steps: z.array(stepSchema).max(30).optional().describe('Make it a checklist: its steps, in order. The kids\' tablets show a checklist as one list while it is on.'),
    },
    async (params) => {
      const today = localToday(now())
      const built = toPattern(params.repeat as RepeatInput, today)
      if ('error' in built) return fail(built.error)
      let time: string | null = null
      if (params.time) {
        time = toClock(params.time)
        if (!time) return fail('time must be HH:MM (24-hour) or like "4:30 PM"')
      }
      const row: Record<string, unknown> = {
        user_id: userId,
        name: params.name.trim(),
        recurrence_pattern: built.pattern,
        visibility: 'active',
        show_on_timeline: true,
      }
      if (time) row.time_of_day = `${time}:00`
      if (params.notes) row.description = params.notes
      if (params.context) row.context = params.context
      if (params.location) row.location = params.location
      if (params.show_on_week !== undefined) row.show_on_week = params.show_on_week
      if (params.show_on_kiosk !== undefined) row.show_on_kiosk = params.show_on_kiosk
      if (params.own_tablet_only !== undefined) row.own_tablet_only = params.own_tablet_only
      if (params.keep_until_done !== undefined) row.keep_until_done = params.keep_until_done

      // Same assignment rules as the in-app assistant: one assignee is also
      // the whole list; a personal (or untagged) routine with no one named is
      // the caller's own, so it passes Today's "my things" filter.
      let all = params.assigned_to_all ?? (params.assigned_to ? [params.assigned_to] : null)
      let one = params.assigned_to ?? all?.[0] ?? null
      const self = await selfMemberId()
      if (!one && self && (params.context === 'personal' || !params.context)) { one = self; all = [self] }
      if (one) row.assigned_to = one
      if (all) row.assigned_to_all = all
      row.scope = scopeFor(params.context, [one, ...(all ?? [])], self)

      // Steps are checked before anything is written.
      if (params.steps?.length) {
        const check = stepRows({ id: 'check', context: params.context ?? null, assigned_to: one, assigned_to_all: all }, params.steps, 0, userId, self)
        if ('error' in check) return fail(check.error)
      }

      const { data, error } = await db.from('routines').insert(row).select(ROUTINE_COLUMNS).single()
      if (error) return fail(error.message)
      const made = data as RoutineRow
      if (!params.steps?.length) return ok(shape(made, today))

      const built2 = stepRows(made, params.steps, 0, userId, self)
      if ('error' in built2) return fail(built2.error)
      const { data: steps, error: serr } = await db.from('routines').insert(built2.rows).select(ROUTINE_COLUMNS)
      if (serr) {
        // No half-made checklist: take the parent back out.
        await db.from('routines').delete().eq('id', made.id)
        return fail(`steps not saved, so the checklist was not made: ${serr.message}`)
      }
      return ok({ ...shape(made, today), steps: ((steps ?? []) as RoutineRow[]).map(stepShape) })
    },
  )

  server.tool(
    'symphony_add_routine_steps',
    `Add steps to the end of an existing checklist routine (or turn a plain routine into a checklist). Use symphony_list_routines with steps_of to see the steps it already has, so you don't add one twice.`,
    {
      routine_id: z.string().describe('The checklist routine\'s UUID (symphony_list_routines)'),
      steps: z.array(stepSchema).min(1).max(30),
    },
    async (params) => {
      const { data: p, error: perr } = await db.from('routines').select(ROUTINE_COLUMNS).eq('id', params.routine_id).single()
      if (perr || !p) return fail(perr?.message ?? 'routine not found')
      const parent = p as RoutineRow
      if (parent.parent_routine_id) return fail(`${parent.name} is itself a step; add steps to its checklist instead`)
      const { data: existing, error: eerr } = await db.from('routines').select('id, parent_routine_id, step_order').eq('parent_routine_id', parent.id)
      if (eerr) return fail(eerr.message)
      const orders = ((existing ?? []) as { parent_routine_id: string | null; step_order: number | null }[])
        .filter((r) => r.parent_routine_id === parent.id).map((r) => r.step_order ?? -1)
      const first = orders.length ? Math.max(...orders, orders.length - 1) + 1 : 0
      const built = stepRows(parent, params.steps, first, userId, await selfMemberId())
      if ('error' in built) return fail(built.error)
      const { data, error } = await db.from('routines').insert(built.rows).select(ROUTINE_COLUMNS)
      if (error) return fail(error.message)
      return ok({ id: parent.id, name: parent.name, added: ((data ?? []) as RoutineRow[]).map(stepShape) })
    },
  )

  server.tool(
    'symphony_list_routines',
    `List repeating items (routines). These are NOT tasks: symphony_list_tasks never shows them.

  Each comes back with "repeats" in plain words, its next few dates and its rule.
  With on_date, returns only those that come up that day, each with that day's status (pending, completed, skipped). Rules made in the app that this tool can't work out (weekend, quarterly, "first Friday", after-completion) are listed separately as "check_in_app".`,
    {
      search: z.string().optional().describe('Name contains (case-insensitive)'),
      context: z.enum(['work', 'family', 'personal']).optional(),
      on_date: z.string().optional().describe('YYYY-MM-DD: only what comes up that day, with its status'),
      include_ended: z.boolean().default(false).describe('Include series whose end date has passed'),
      steps_of: z.string().optional().describe('A checklist routine\'s UUID: list just its steps, in order'),
    },
    async (params) => {
      if (params.on_date !== undefined && !isYmd(params.on_date)) return fail('on_date must be YYYY-MM-DD')
      const today = localToday(now())
      if (params.steps_of) {
        const { data, error } = await db.from('routines').select(ROUTINE_COLUMNS).eq('parent_routine_id', params.steps_of).order('step_order')
        if (error) return fail(error.message)
        const rows = ((data ?? []) as RoutineRow[]).filter((r) => r.parent_routine_id === params.steps_of)
        return ok({ routine_id: params.steps_of, count: rows.length, steps: rows.map(stepShape) })
      }
      let q = db.from('routines').select(ROUTINE_COLUMNS).order('name')
      if (params.search) q = q.ilike('name', `%${params.search}%`)
      if (params.context) q = q.eq('context', params.context)
      const { data, error } = await q.limit(200)
      if (error) return fail(error.message)
      let rows = (data ?? []) as RoutineRow[]
      if (!params.include_ended && !params.on_date) {
        rows = rows.filter((r) => !(typeof r.recurrence_pattern?.end_date === 'string' && r.recurrence_pattern.end_date.slice(0, 10) < today))
      }
      if (!params.on_date) return ok({ count: rows.length, routines: rows.map((r) => shape(r, today)) })

      const found = await routinesDueOn(db, params.on_date, rows)
      if ('error' in found) return fail(found.error)
      return ok({
        date: params.on_date,
        count: found.due.length,
        routines: found.due.map((r) => ({ ...shape(r, today), status: r.status })),
        ...(found.unknown.length ? { check_in_app: found.unknown.map((r) => ({ id: r.id, name: r.name, repeats: describePattern(r.recurrence_pattern) })) } : {}),
      })
    },
  )

  server.tool(
    'symphony_update_routine',
    `Change a repeating item. Changes apply from now on; days already ticked off or skipped keep their status.

  - New schedule: pass repeat (replaces the whole rule; give starts_on to keep its original start).
  - End it after a date ("last lesson is Jan 12", "stop the reminders"): pass ends_on alone, which keeps the rest of the rule. null removes the end.
  - One day only ("no skating Dec 22"): don't use this; use symphony_mark_routine_day with status "skipped".`,
    {
      id: z.string().describe('Routine UUID (symphony_list_routines)'),
      name: z.string().min(1).optional(),
      repeat: repeatSchema.optional(),
      ends_on: z.string().nullable().optional().describe('YYYY-MM-DD last day, or null for no end. Ignored when repeat is given (put ends_on inside repeat).'),
      time: z.string().nullable().optional().describe('HH:MM or "4:30 PM"; null for any time'),
      notes: z.string().nullable().optional(),
      context: z.enum(['work', 'family', 'personal']).nullable().optional(),
      assigned_to: z.string().nullable().optional(),
      assigned_to_all: z.array(z.string()).nullable().optional(),
      location: z.string().nullable().optional(),
      show_on_week: z.boolean().optional(),
      show_on_kiosk: z.boolean().optional(),
      own_tablet_only: z.boolean().optional(),
      keep_until_done: z.boolean().optional(),
    },
    async (params) => {
      const today = localToday(now())
      const { data: before, error: rerr } = await db.from('routines').select(ROUTINE_COLUMNS).eq('id', params.id).single()
      if (rerr || !before) return fail(rerr?.message ?? 'routine not found')
      const was = before as RoutineRow
      const updates: Record<string, unknown> = {}

      if (params.repeat) {
        const built = toPattern(params.repeat as RepeatInput, today)
        if ('error' in built) return fail(built.error)
        updates.recurrence_pattern = built.pattern
      } else if (params.ends_on !== undefined) {
        const p = { ...(was.recurrence_pattern ?? { type: 'daily' }) } as StoredPattern
        if (params.ends_on === null) delete p.end_date
        else {
          if (!isYmd(params.ends_on)) return fail('ends_on must be YYYY-MM-DD')
          if (typeof p.start_date === 'string' && params.ends_on < p.start_date.slice(0, 10)) return fail('ends_on is before the series starts')
          p.end_date = params.ends_on
        }
        updates.recurrence_pattern = p
      }
      if (params.time !== undefined) {
        if (params.time === null) updates.time_of_day = null
        else {
          const t = toClock(params.time)
          if (!t) return fail('time must be HH:MM (24-hour) or like "4:30 PM"')
          updates.time_of_day = `${t}:00`
        }
      }
      if (params.name !== undefined) updates.name = params.name.trim()
      if (params.notes !== undefined) updates.description = params.notes
      if (params.location !== undefined) updates.location = params.location
      if (params.show_on_week !== undefined) updates.show_on_week = params.show_on_week
      if (params.show_on_kiosk !== undefined) updates.show_on_kiosk = params.show_on_kiosk
      if (params.own_tablet_only !== undefined) updates.own_tablet_only = params.own_tablet_only
      if (params.keep_until_done !== undefined) updates.keep_until_done = params.keep_until_done
      if (params.context !== undefined) updates.context = params.context
      if (params.assigned_to !== undefined) {
        updates.assigned_to = params.assigned_to
        if (params.assigned_to_all === undefined) updates.assigned_to_all = params.assigned_to ? [params.assigned_to] : null
      }
      if (params.assigned_to_all !== undefined) {
        updates.assigned_to_all = params.assigned_to_all
        if (params.assigned_to === undefined) updates.assigned_to = params.assigned_to_all?.[0] ?? null
      }
      // Scope follows the row as it will BE whenever its domain or people move.
      if ('context' in updates || 'assigned_to' in updates || 'assigned_to_all' in updates) {
        const next = { ...was, ...updates } as RoutineRow
        updates.scope = scopeFor(next.context, [next.assigned_to, ...(next.assigned_to_all ?? [])], await selfMemberId())
      }
      if (!Object.keys(updates).length) return fail('nothing to change')

      const { data, error } = await db.from('routines').update(updates).eq('id', params.id).select(ROUTINE_COLUMNS).single()
      if (error) return fail(error.message)
      return ok(shape(data as RoutineRow, today))
    },
  )

  server.tool(
    'symphony_mark_routine_day',
    `Tick off, skip, or reset ONE day of a repeating item. The series carries on either way.
  - Done: status "completed". Not happening that day ("no skating Dec 22, winter break"): status "skipped". Undo: status "pending".`,
    {
      id: z.string().describe('Routine UUID'),
      date: z.string().describe('The day, YYYY-MM-DD'),
      status: z.enum(['completed', 'skipped', 'pending']),
    },
    async (params) => {
      if (!isYmd(params.date)) return fail('date must be YYYY-MM-DD')
      const { data: r, error: rerr } = await db.from('routines').select('id, name, recurrence_pattern').eq('id', params.id).single()
      if (rerr || !r) return fail(rerr?.message ?? 'routine not found')
      const routine = r as RoutineRow
      if (occursOn(routine.recurrence_pattern, params.date) === false) {
        return fail(`${routine.name} doesn't come up on ${params.date} (${describePattern(routine.recurrence_pattern)})`)
      }
      const at = new Date().toISOString()
      const fields = {
        status: params.status,
        completed_at: params.status === 'completed' ? at : null,
        skipped_at: params.status === 'skipped' ? at : null,
        updated_at: at,
      }
      const { data: found, error: ferr } = await db.from('actionable_instances')
        .select('id').eq('entity_type', 'routine').eq('entity_id', params.id).eq('date', params.date).limit(1)
      if (ferr) return fail(ferr.message)
      const existing = (found as { id: string }[] | null)?.[0]
      const write = existing
        ? db.from('actionable_instances').update(fields).eq('id', existing.id)
        : db.from('actionable_instances').insert({ user_id: userId, entity_type: 'routine', entity_id: params.id, date: params.date, ...fields })
      const { error } = await write
      if (error) return fail(error.message)
      return ok({ id: params.id, name: routine.name, date: params.date, status: params.status })
    },
  )
}
