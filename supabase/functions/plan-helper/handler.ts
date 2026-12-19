// The plan-helper function's logic, with the database, the (allowance-guarded)
// model fetch, the env and the clock passed in so it can be tested.
//   look: read a dated trip as the signed-in user, ask the model (with web
//     search) for sourced suggestions, and hold them in plan_suggestions.
//   talk: let the person correct those suggestions in conversation.
// Every read and write goes through the caller's RLS client.
import { AiUsageError } from '../_shared/aiUsage.ts'
import { loadTripContext, scopeIndex, taskTargets, type TripContext } from './context.ts'
import { mergeRun, toRows, validate, type Incoming, type Scope } from './suggestions.ts'
import { applyTalkTool, TALK_TOOLS, talkSystem, type OpenSuggestion } from './talk.ts'
import { lookMessages, SAVE_TOOL, type Earlier } from './travel.ts'

// deno-lint-ignore no-explicit-any
type Db = { from: (table: string) => any }
export type Deps = {
  db: Db
  userId: string
  /** Already wrapped by guardedAiFetch(db, 'plan-helper'). */
  fetch: typeof fetch
  env: { apiKey: string; model?: string | null }
  now: () => Date
  /** A look's overall limit, kept under the platform's; default LOOK_DEADLINE_MS. */
  deadlineMs?: number
  /** A talk's overall limit, kept under the app's 120 s wait; default TALK_DEADLINE_MS. */
  talkDeadlineMs?: number
}
export type Reply = { status: number; body: Record<string, unknown> }
type Block = { type: string; name?: string; id?: string; input?: unknown; text?: string }
type Msg = { role: 'user' | 'assistant'; content: unknown }

// The same allow-list as symphony-agent's AGENT_MODELS (an edge function's
// index.ts can't be imported: it starts a server). The key is the API model id.
export const AGENT_MODELS = {
  'claude-sonnet-4-6': { max_tokens: 2048 },
  'claude-sonnet-5-5': { max_tokens: 8192, output_config: { effort: 'medium' } },
} as const
type Model = keyof typeof AGENT_MODELS
const pickModel = (name?: string | null): Model => (name && name in AGENT_MODELS ? name as Model : 'claude-sonnet-5-5')

// symphony-agent/webAccess.ts's search tool, with 5 searches per look.
const WEB_SEARCH = { type: 'web_search_20260209', name: 'web_search', max_uses: 5 }
const LOOK_MAX_TOKENS = 16000 // room for thinking plus a full set of suggestions
const LOOK_CALLS = 6 // paused server-tool turns plus one nudge
const TALK_TOOL_TURNS = 6
const RUNNING_FRESH_MS = 3 * 60_000
// Under the edge function's wall-clock limit (150 s), so a look always gets to finish its run.
const LOOK_DEADLINE_MS = 120_000
// Under the app's 120 s wait, so a talk always answers in words.
const TALK_DEADLINE_MS = 100_000
const TALK_TURNS = 20
const TIMED_OUT = 'timed out'
class TimedOut extends Error { constructor() { super(TIMED_OUT) } }
const YMD = /^\d{4}-\d{2}-\d{2}$/
const NUDGE = 'Now call save_suggestions once with every item. Do not answer in text.'
// What the person sees when something fails; the detail goes to the run row and the log.
export const TRY_AGAIN = "Couldn't do that just now. Try again."
export const TOO_LONG = 'That took too long. Try again.'

const ok = (body: Record<string, unknown>): Reply => ({ status: 200, body: { ok: true, ...body } })
const refuse = (status: number, code: string, error: string, extra: Record<string, unknown> = {}): Reply => ({ status, body: { ok: false, code, error, ...extra } })
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

async function callModel(deps: Deps, req: { system: string; messages: Msg[]; tools: unknown[]; maxTokens?: number; container?: string | null; signal?: AbortSignal }) {
  const model = pickModel(deps.env.model)
  const res = await deps.fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal: req.signal,
    headers: { 'x-api-key': deps.env.apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      ...AGENT_MODELS[model],
      ...(req.maxTokens ? { max_tokens: req.maxTokens } : {}),
      system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
      tools: req.tools,
      messages: req.messages,
      ...(req.container ? { container: req.container } : {}),
    }),
  })
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const json = await res.json()
  return { content: (json.content ?? []) as Block[], stop: String(json.stop_reason ?? 'end_turn'), container: (json.container?.id ?? null) as string | null }
}

/** The model's save_suggestions input (null if it never called it) and its last stop reason. Search runs server-side. */
async function askForSuggestions(deps: Deps, ctx: TripContext, before: Earlier[], overdue: () => boolean, signal: AbortSignal): Promise<{ input: unknown | null; stop: string }> {
  const { system, user } = lookMessages(ctx, before)
  const messages: Msg[] = [{ role: 'user', content: user }]
  let container: string | null = null
  let nudged = false
  let stop = 'none'
  for (let n = 0; n < LOOK_CALLS; n++) {
    if (overdue()) throw new TimedOut()
    const res = await callModel(deps, { system, messages, tools: [WEB_SEARCH, SAVE_TOOL], maxTokens: LOOK_MAX_TOKENS, container, signal })
    container = res.container ?? container
    stop = res.stop
    const save = res.content.find((b) => b.type === 'tool_use' && b.name === SAVE_TOOL.name)
    if (save) return { input: save.input ?? null, stop }
    messages.push({ role: 'assistant', content: res.content })
    if (res.stop === 'pause_turn') continue
    // Forced tool_choice is refused on Sonnet 5.5, so the save is asked for in words, once.
    if (res.stop === 'end_turn' && !nudged) { nudged = true; messages.push({ role: 'user', content: NUDGE }); continue }
    return { input: null, stop }
  }
  return { input: null, stop }
}

/** Scopes come from the context, never from the model. Unknown ids are private; web sources carry none.
 *  A move's target counts like a source (an unknown target is private), and a key the
 *  caller already holds privately stays private, so a reused key can't share it. */
export function fixScopes(items: Incoming[], index: Map<string, Scope>, privateKeys: Set<string>): Incoming[] {
  return items.map((item) => {
    const sources = item.sources.map((s) => {
      const { scope: _claimed, ...rest } = s
      return s.table === 'web' ? rest : { ...rest, scope: index.get(s.id) ?? 'individual' }
    })
    const privateTarget = (item.actions ?? []).some((a) => a.kind === 'move_task' && (index.get(a.taskId) ?? 'individual') === 'individual')
    return { ...item, sources, ...(privateTarget || privateKeys.has(item.key) ? { private: true } : {}) }
  })
}

/** Moves only of tasks on the trip (the trip, its legs, its days' tasks); the others are dropped and named. */
function keepKnownMoves(items: Incoming[], targets: Set<string>): { items: Incoming[]; dropped: string[] } {
  const dropped: string[] = []
  const kept = items.map((item) => {
    if (!item.actions) return item
    const actions = item.actions.filter((a) => a.kind !== 'move_task' || targets.has(a.taskId))
    if (actions.length === item.actions.length) return item
    dropped.push(`${item.key}: move of a task not on the trip`)
    const { actions: _all, ...rest } = item
    return actions.length ? { ...rest, actions } : rest
  })
  return { items: kept, dropped }
}

async function look(deps: Deps, taskId: string, today: string, tripScope: Scope): Promise<Reply> {
  const { db, userId } = deps
  const now = deps.now()
  const { data: busy } = await db.from('plan_runs').select('id, started_at').eq('task_id', taskId).eq('status', 'running')
    .order('started_at', { ascending: false }).limit(1).maybeSingle()
  if (busy && now.getTime() - new Date(busy.started_at).getTime() < RUNNING_FRESH_MS) {
    return { status: 200, body: { ok: true, runId: busy.id, count: 0, already: true } }
  }
  // A look cut off before it could finish (the platform stopped it) left its
  // run 'running'. Close every such run before starting a new one.
  if (busy) {
    await db.from('plan_runs').update({ status: 'failed', error: TIMED_OUT, finished_at: now.toISOString() })
      .eq('task_id', taskId).eq('status', 'running').lt('started_at', new Date(now.getTime() - RUNNING_FRESH_MS).toISOString())
  }

  const { data: run, error: runErr } = await db.from('plan_runs')
    .insert({ task_id: taskId, user_id: userId, scope: tripScope, status: 'running', started_at: now.toISOString() }).select('id').single()
  if (runErr || !run) {
    console.error('plan-helper: could not start a run', runErr?.message)
    return refuse(200, 'failed', TRY_AGAIN)
  }
  const runId: string = run.id
  const finish = (status: 'ok' | 'limited' | 'failed', error: string | null) =>
    db.from('plan_runs').update({ status, error, finished_at: deps.now().toISOString() }).eq('id', runId)
  // The deadline is checked on the clock before each model call, and aborts a call in flight.
  const deadline = deps.deadlineMs ?? LOOK_DEADLINE_MS
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), deadline)
  const overdue = () => abort.signal.aborted || deps.now().getTime() - now.getTime() >= deadline

  try {
    const ctx = await loadTripContext(db, userId, taskId, today)
    if (!ctx) { await finish('ok', null); return ok({ runId, count: 0 }) }

    // What was suggested before (as the caller sees it): the model reuses these keys and leaves settled ones alone.
    const { data: earlier, error: earlierErr } = await db.from('plan_suggestions').select('key, scope, status, reason, payload').eq('task_id', taskId)
    if (earlierErr) throw new Error(earlierErr.message)
    const before = (earlier ?? []) as Earlier[]

    const ask = await askForSuggestions(deps, ctx, before, overdue, abort.signal)
    if (ask.input === null) {
      await finish('failed', `no suggestions saved (stop: ${ask.stop})`)
      return refuse(200, 'failed', TRY_AGAIN, { runId })
    }
    const { items, dropped: invalid } = validate(ask.input)
    const privateKeys = new Set(before.filter((e) => e.scope === 'individual').map((e) => e.key))
    const scoped = fixScopes(items, scopeIndex(ctx, before), privateKeys)
    const { items: checked, dropped: moves } = keepKnownMoves(scoped, taskTargets(ctx))
    const dropped = [...invalid, ...moves]
    const rows = toRows(checked, ctx.trip.scope)

    const { data: existing, error: readErr } = await db.from('plan_suggestions').select('key, scope, status, user_id, kind, payload').eq('task_id', taskId)
    if (readErr) throw new Error(readErr.message)
    const { upsert, removeKeys } = mergeRun(existing ?? [], rows, userId)

    // One row at a time, so a row the database refuses doesn't lose the rest.
    // The identity is (task_id, share_key, key); share_key is generated from
    // scope and owner. user_id is never sent, so an existing shared row keeps
    // its owner and a new row defaults to the caller.
    const problems: string[] = []
    let count = 0
    for (const r of upsert) {
      const { error } = await db.from('plan_suggestions')
        .upsert({ task_id: taskId, scope: r.scope, key: r.key, part: r.part, kind: r.kind, payload: r.payload, run_id: runId }, { onConflict: 'task_id,share_key,key' })
      if (error) problems.push(`${r.key}: ${error.message}`)
      else count++
    }
    for (const k of removeKeys) {
      const { error } = await db.from('plan_suggestions').delete().eq('task_id', taskId).eq('share_key', k.shareKey).eq('key', k.key).eq('status', 'open')
      if (error) problems.push(`remove ${k.key}: ${error.message}`)
    }
    const notes = [...problems, ...dropped.map((d) => `dropped ${d}`)]
    await finish('ok', notes.length ? notes.join('; ').slice(0, 2000) : null)
    return ok({ runId, count })
  } catch (e) {
    if (e instanceof TimedOut || abort.signal.aborted) {
      await finish('failed', TIMED_OUT)
      return refuse(200, 'failed', TOO_LONG, { runId })
    }
    if (e instanceof AiUsageError) {
      await finish('limited', e.code)
      return refuse(200, e.code, e.message, { runId, ...(e.retryAt ? { retry_at: e.retryAt } : {}) })
    }
    console.error('plan-helper look failed', e)
    await finish('failed', message(e).slice(0, 2000))
    return refuse(200, 'failed', TRY_AGAIN, { runId })
  } finally {
    clearTimeout(timer)
  }
}

/** The talk so far, cut to its last TALK_TURNS turns and starting on the person's. Null when malformed. */
function parseMessages(raw: unknown): Msg[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const out: Msg[] = []
  for (const m of raw.slice(-TALK_TURNS)) {
    const role = (m as { role?: unknown })?.role
    const content = (m as { content?: unknown })?.content
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string' || !content.trim()) return null
    out.push({ role, content: content.slice(0, 4000) })
  }
  while (out.length && out[0].role !== 'user') out.shift()
  return out.length && out[out.length - 1].role === 'user' ? out : null
}

async function talk(deps: Deps, taskId: string, today: string, history: Msg[]): Promise<Reply> {
  const { db, userId } = deps
  let changed = false
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), deps.talkDeadlineMs ?? TALK_DEADLINE_MS)
  try {
    const ctx = await loadTripContext(db, userId, taskId, today)
    if (!ctx) return ok({ reply: 'This trip needs dates that are still ahead before I can help with it.', changed: false })
    const { data: open } = await db.from('plan_suggestions').select('key, part, kind, scope, payload').eq('task_id', taskId).eq('status', 'open')
    const system = talkSystem(ctx, (open ?? []) as OpenSuggestion[])
    const messages: Msg[] = [...history]
    const talkCtx = { userId, taskId, tripScope: ctx.trip.scope }
    let lastText = ''
    for (let turn = 0; turn <= TALK_TOOL_TURNS; turn++) {
      if (abort.signal.aborted) throw new TimedOut()
      const res = await callModel(deps, { system, messages, tools: TALK_TOOLS, signal: abort.signal })
      const said = res.content.filter((b) => b.type === 'text' && b.text).map((b) => b.text).join('\n').trim()
      if (said) lastText = said
      const uses = res.content.filter((b) => b.type === 'tool_use')
      if (!uses.length || turn === TALK_TOOL_TURNS) break
      const results = []
      for (const u of uses) {
        const out = await applyTalkTool(db, talkCtx, u.name ?? '', u.input)
        changed ||= out.changed
        results.push({ type: 'tool_result', tool_use_id: u.id, content: out.result, ...(out.changed ? {} : { is_error: true }) })
      }
      messages.push({ role: 'assistant', content: res.content }, { role: 'user', content: results })
    }
    return ok({ reply: lastText || (changed ? 'Done.' : 'I could not do that.'), changed })
  } catch (e) {
    if (e instanceof TimedOut || abort.signal.aborted) return refuse(200, 'failed', TOO_LONG, { changed })
    if (e instanceof AiUsageError) return refuse(200, e.code, e.message, { changed, ...(e.retryAt ? { retry_at: e.retryAt } : {}) })
    console.error('plan-helper talk failed', e)
    return refuse(200, 'failed', TRY_AGAIN, { changed })
  } finally {
    clearTimeout(timer)
  }
}

export async function handle(body: unknown, deps: Deps): Promise<Reply> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const { action, taskId, today } = b
  if ((action !== 'look' && action !== 'talk') || typeof taskId !== 'string' || !taskId || typeof today !== 'string' || !YMD.test(today)) {
    return refuse(400, 'bad_request', 'Expected { action: "look" | "talk", taskId, today: "YYYY-MM-DD" }')
  }
  const history = action === 'talk' ? parseMessages(b.messages) : null
  if (action === 'talk' && !history) return refuse(400, 'bad_request', 'messages must be user/assistant text, starting and ending with the person')

  // Nothing is written for a task the caller can't read.
  const { data: task } = await deps.db.from('tasks').select('id, scope').eq('id', taskId).maybeSingle()
  if (!task) return refuse(200, 'not_found', 'That trip could not be found.')
  const tripScope: Scope = task.scope === 'couple' || task.scope === 'compound' ? task.scope : 'individual'
  return action === 'look' ? look(deps, taskId, today, tripScope) : talk(deps, taskId, today, history!)
}
