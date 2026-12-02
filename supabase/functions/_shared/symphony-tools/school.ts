// The school digest's tools (spec 2026-12-02, school digest on Scott's laptop).
// Claude on the laptop reads the day's school messages, decides what is
// homework, a notice or an event, and uses these to write them the way the
// app always has. Everything runs on ctx.db, the signed-in person's own
// client: row-level security decides what they may read and write.
//
// The homework rules are school-digest/lib/homework.ts, unchanged: Claude
// says WHAT the work is; planHomework decides the rows and the dedupe.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { MIN_CONFIDENCE, planHomework, type HomeworkItem, type HomeworkRow } from '../../school-digest/lib/homework.ts'
import { itemsMatch } from '../../extract-email/lib/plan.ts'
import { dayIn, loadHomeworkContext } from '../schoolHomework.ts'
import { APP_TZ } from '../schedule.ts'
import type { ToolContext } from './register.ts'

export const SCHOOL_TOOL_NAMES = [
  'symphony_school_messages',
  'symphony_add_homework',
  'symphony_post_notice',
  'symphony_list_school_events',
  'symphony_record_school_event',
  'symphony_finish_school_digest',
] as const

/** A notice the wall already shows (it reads the last 14 days). */
const NOTICE_DAYS = 14
const MAX_MESSAGES = 500

const ok = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] })
// isError, so the model sees a failure as a failure (and does not go on to finish).
const fail = (message: string) => ({ content: [{ type: 'text' as const, text: `Error: ${message}` }], isError: true })

/** Homework finished this recently still blocks a re-add: a run that wrote it
 * and then died is retried the next day, after the kids may have done it. A
 * weekly "Reading log" finished a week ago is new work again. */
const RECENTLY_DONE_MS = 3 * 86_400_000

/** YYYY-MM-DD `days` before `ymd`. */
function ymdMinus(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

/** "Mon Nov 30, 9:00 AM" on the household's clock. */
function localLabel(iso: string, tz: string): string {
  const d = new Date(iso)
  const day = d.toLocaleDateString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '')
  const time = d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })
  return `${day}, ${time}`
}

const homeworkItem = z.object({
  kind: z.enum(['homework', 'paper']).describe('"homework": a student does or hands it in. "paper": a parent reads, signs, fills in or pays, and the child brings it back.'),
  title: z.string().describe('Short and concrete, as the child would say it. No child name.'),
  for: z.union([z.array(z.string()), z.literal('everyone')]).describe("Children's first names, or \"everyone\" for a whole class with no child named."),
  due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('YYYY-MM-DD, resolved against the day the message was SENT. Omit if unknown (the next school day is used).'),
  detail: z.string().optional(),
  source: z.string().describe('The source label the message came from.'),
  source_quote: z.string().describe('The exact sentence(s) it came from.'),
  confidence: z.number().min(0).max(1),
})

const digestSection = z.object({
  source: z.string(),
  toDo: z.array(z.object({ title: z.string(), when: z.string().optional(), details: z.string().optional() })),
  goodToKnow: z.array(z.string()),
  chatter: z.string(),
})

export function registerSchoolTools(server: McpServer, ctx: ToolContext): void {
  const db = ctx.db
  const now = ctx.now ?? (() => new Date())

  server.tool(
    'symphony_school_messages',
    'Read the school messages (ClassDojo posts, school WhatsApp groups) the school digest has not covered yet, oldest first, grouped by source, with the household\'s children and today\'s date. Use this first in a school digest run. Pass since_hours only for a trial (dry) run: it returns everything stored in that window, handled or not.',
    { since_hours: z.number().positive().optional() },
    async ({ since_hours }) => {
      const hw = await loadHomeworkContext(db, ctx.userId, now())
      if (!hw) return fail('no household')
      let q = db.from('school_feed_messages')
        .select('id, connector, source_label, sent_at, created_at, sender, text')
        .eq('household_id', hw.householdId)
      q = since_hours
        ? q.gte('created_at', new Date(now().getTime() - since_hours * 3_600_000).toISOString())
        : q.is('handled_at', null)
      // Stored order (created_at, id), so read_until is a clean cutoff: every
      // row at or before it was returned. Shown to Claude in sent order.
      const { data, error } = await q.order('created_at', { ascending: true }).order('id', { ascending: true }).limit(MAX_MESSAGES)
      if (error) return fail(error.message)
      type Row = { id: string; connector: string; source_label: string; sent_at: string; created_at: string; sender: string; text: string }
      const rows = (data ?? []) as Row[]
      const last = rows[rows.length - 1]
      const bySource = new Map<string, { label: string; connector: string; messages: unknown[] }>()
      for (const m of [...rows].sort((a, b) => a.sent_at.localeCompare(b.sent_at))) {
        const s = bySource.get(m.source_label) ?? { label: m.source_label, connector: m.connector, messages: [] }
        s.messages.push({ id: m.id, sent_at: m.sent_at, local: localLabel(m.sent_at, hw.timezone), sender: m.sender, text: m.text })
        bySource.set(m.source_label, s)
      }
      return ok({
        today: hw.today.ymd,
        weekday: hw.today.weekday,
        timezone: hw.timezone,
        children: hw.members.filter((m) => m.isChild).map((m) => ({ id: m.id, name: m.name })),
        count: (data ?? []).length,
        truncated: (data ?? []).length === MAX_MESSAGES,
        sources: [...bySource.values()],
        read_until: last ? { created_at: last.created_at, id: last.id } : null,
      })
    },
  )

  server.tool(
    'symphony_add_homework',
    'Put children\'s school work on the kitchen wall: homework, or a paper to sign and return. Give each piece of work once; Symphony assigns it to the right child, dates it, and skips anything already there (safe to call again after a failed run). dry_run: true writes nothing and reports what would be added.',
    { items: z.array(homeworkItem), dry_run: z.boolean().optional() },
    async ({ items, dry_run }) => {
      const hw = await loadHomeworkContext(db, ctx.userId, now())
      if (!hw) return fail('no household')
      const names = new Map(hw.members.map((m) => [m.id, m.name]))
      const cutoff = now().getTime() - RECENTLY_DONE_MS
      const existing = hw.existing.map((e) => (e.completed && (e.category ?? 'homework') === 'homework' && e.completed_at && Date.parse(e.completed_at) >= cutoff
        ? { ...e, completed: false } // counts as still there, for the dedupe only
        : e))
      const base = { members: hw.members, userId: ctx.userId, todayYmd: hw.today.ymd }
      const rows: HomeworkRow[] = []
      const added: { title: string; for: string[]; due: string; kind: string }[] = []
      const skipped: { title: string; reason: 'duplicate' | 'low confidence' | 'no child' }[] = []
      for (const item of items as HomeworkItem[]) {
        if (item.confidence < MIN_CONFIDENCE) { skipped.push({ title: item.title, reason: 'low confidence' }); continue }
        const mine = planHomework({ ...base, items: [item], existing: [...existing, ...rows] })
        if (mine.length === 0) {
          const forSomeone = planHomework({ ...base, items: [item], existing: [] }).length > 0
          skipped.push({ title: item.title, reason: forSomeone ? 'duplicate' : 'no child' })
          continue
        }
        rows.push(...mine)
        for (const r of mine) {
          const who = r.assigned_to ? [r.assigned_to] : r.assigned_to_all ?? []
          added.push({ title: r.title, for: who.map((id) => names.get(id) ?? id), due: r.needed_on, kind: r.category })
        }
      }
      if (rows.length > 0 && !dry_run) {
        const { error } = await db.from('tasks').insert(rows)
        if (error) return fail(`homework insert failed: ${error.message}`)
      }
      return ok({ ...(dry_run ? { dry_run: true } : {}), added, skipped })
    },
  )

  server.tool(
    'symphony_post_notice',
    'Post a school announcement on the kitchen wall (shown on a child\'s page for 14 days): a schedule change, a dress-up day, early dismissal, a policy the family must know. Not for chatter, photos or thanks. Leave child_id out when it is for everyone. Skips a notice already posted in the last 14 days. dry_run: true writes nothing.',
    {
      text: z.string().min(1).describe('One or two plain sentences.'),
      child_id: z.string().optional().describe('A child id from symphony_school_messages; omit for everyone.'),
      sender_label: z.string().describe('Where it came from, e.g. the class or group name.'),
      dry_run: z.boolean().optional(),
    },
    async ({ text, child_id, sender_label, dry_run }) => {
      const hw = await loadHomeworkContext(db, ctx.userId, now())
      if (!hw) return fail('no household')
      if (child_id && !hw.members.some((m) => m.id === child_id && m.isChild)) return fail(`${child_id} is not a child in this household`)
      let q = db.from('notices').select('text, family_member_id').gte('received_on', ymdMinus(hw.today.ymd, NOTICE_DAYS))
      q = child_id ? q.eq('family_member_id', child_id) : q.is('family_member_id', null)
      const { data, error } = await q
      if (error) return fail(error.message)
      if (((data ?? []) as { text: string }[]).some((n) => itemsMatch(n.text, text))) return ok({ posted: false, reason: 'duplicate' })
      if (dry_run) return ok({ posted: false, dry_run: true, would_post: true })
      const { error: insertError } = await db.from('notices').insert({
        user_id: ctx.userId, family_member_id: child_id ?? null, text, sender_label, received_on: hw.today.ymd,
      })
      if (insertError) return fail(insertError.message)
      return ok({ posted: true })
    },
  )

  server.tool(
    'symphony_list_school_events',
    'List the calendar events the school digest itself added (calendar id, event id, date, title). Only these may be updated or deleted when a later message moves or cancels them; never edit an event that is not on this list.',
    { days_back: z.number().int().positive().optional().describe('Default 60.') },
    async ({ days_back }) => {
      const today = dayIn(now(), APP_TZ).ymd
      const { data, error } = await db.from('school_digest_events')
        .select('calendar_id, event_id, event_date, title, source_quote')
        .eq('status', 'active')
        .gte('event_date', ymdMinus(today, days_back ?? 60))
        .order('event_date', { ascending: true })
      if (error) return fail(error.message)
      return ok({ events: data ?? [] })
    },
  )

  server.tool(
    'symphony_record_school_event',
    'Record a calendar event the school digest just created, updated (status "active") or deleted (status "deleted"), so later runs know it is theirs to change.',
    {
      calendar_id: z.string(),
      event_id: z.string(),
      event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      title: z.string(),
      source_quote: z.string().optional(),
      status: z.enum(['active', 'deleted']),
    },
    async (p) => {
      const { data: mine } = await db.from('household_members').select('household_id').eq('user_id', ctx.userId).eq('status', 'active').limit(1)
      const householdId = mine?.[0]?.household_id
      if (!householdId) return fail('no household')
      const { error } = await db.from('school_digest_events').upsert({
        household_id: householdId,
        calendar_id: p.calendar_id,
        event_id: p.event_id,
        event_date: p.event_date,
        title: p.title,
        source_quote: p.source_quote ?? null,
        status: p.status,
        updated_at: now().toISOString(),
      }, { onConflict: 'calendar_id,event_id' })
      if (error) return fail(error.message)
      return ok({ recorded: true })
    },
  )

  server.tool(
    'symphony_finish_school_digest',
    'The LAST step of a school digest run, after the email has gone: keeps a copy for More → School digest and marks every message up to read_until (from symphony_school_messages) as handled. Never call it in a dry run. If anything before this failed, do not call it, so the next run reads the same messages again.',
    {
      digest_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      date_label: z.string().describe('As in the subject, e.g. "Wed, Dec 2".'),
      sections: z.array(digestSection).describe('One per source, as emailed. Calendar, homework and wall additions may go in one more section with source "Added by the digest".'),
      read_until: z.object({ created_at: z.string(), id: z.string() }).describe('Exactly the read_until that symphony_school_messages returned.'),
    },
    async (p) => {
      const toDo = p.sections.reduce((n, s) => n + s.toDo.length, 0)
      const { data, error } = await db.rpc('finish_school_digest', {
        p_digest_date: p.digest_date,
        p_date_label: p.date_label,
        p_sections: p.sections,
        p_to_do_count: toDo,
        p_until_created_at: p.read_until.created_at,
        p_until_id: p.read_until.id,
      })
      if (error) return fail(error.message)
      const r = data as { digest_id: string; marked: number }
      if (!r?.digest_id || !(r.marked > 0)) return fail('no messages were marked handled; the digest was not finished')
      return ok({ digest_id: r.digest_id, marked: r.marked })
    },
  )
}
