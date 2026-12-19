# Helpers, phase 1 (travel) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a dated trip is opened in the Station (iPhone and Mac), Symphony has already looked into it: Needs you, full checklists built from past lists, a few sourced ideas, all dashed until kept, and a talk bar that rewrites them and remembers "always" facts in a shared household memory.

**Architecture:** A new table `plan_suggestions` holds suggestions (the holding area) under the same scope-based privacy rules as tasks, and `plan_runs` records each run. A new edge function `plan-helper` serves two actions as the signed-in user: `look` (one generation run with the travel skill, web search capped, results validated and merged) and `talk` (a conversation scoped to one trip that can rewrite suggestions, set the hotel, and remember facts). The SwiftUI `TripUnfold` reads suggestions directly through supabase-swift and calls the function. Keeping a suggestion turns it into real data: a child task, a Symphony list, or a task move.

**Tech Stack:** Postgres + RLS (Supabase), Deno edge function (Anthropic Messages API with the server-side `web_search` tool), vitest for function modules, SwiftUI + supabase-swift, XCTest.

**Spec:** `docs/superpowers/specs/2026-12-19-helpers-design.md`

## Global Constraints

- Every read and write runs as the signed-in user, through an RLS client built from their JWT. Never use a service-role client to get around privacy.
- Privacy follows tasks: a row is visible to its owner, or to household members when `scope` is `couple` or `compound` (`user_id in (select public.my_household_user_ids())`). Private is `scope = 'individual'`.
- A suggestion whose sources include any `individual` item, or which the model marks private (for example health), is stored `individual`. Otherwise it takes the trip's scope.
- Nothing in Today, Week, the wall or any count reads `plan_suggestions`.
- At most 3 ideas per part. Zero is allowed. Every idea carries `why` and at least one source.
- Model: env `SYMPHONY_AGENT_MODEL`, the same allow-list as `symphony-agent` (`claude-sonnet-4-6` | `claude-sonnet-5-5`), default `claude-sonnet-5-5`. `web_search` `max_uses: 5` per look.
- Calls go through `guardedAiFetch(db, 'plan-helper')` (`_shared/aiUsage.ts`). A refusal returns `{ code, error }` and the app shows "Couldn't look into this yet" with Retry. A run never fails silently: each one writes a `plan_runs` row with `ok | limited | failed`.
- Household memory is a `notes` row titled `What our household knows`, `scope = 'compound'`. Personal memory stays the existing `What Symphony knows` note.
- Copy uses plain words, no emoji, and lucide-style or SF Symbol icons. Dashed `#1b6a64` border on `#eef6f3` fill = suggested. Solid = the person's.
- The public repo carries no family names, addresses or health details (fixtures use Liam, Mia, "the dog", "the grandparents").
- Commits end with the session's Co-Authored-By and Claude-Session lines.

## Review Focus

1. **A trip with no dates, or a past trip:** no run, and no "looking into this" spinner. The Station shows the trip as today. Test in Task 6 (`shouldLook`).
2. **Two people open the same family trip on the same morning:** one run per trip per day. The second open reuses it, with no duplicate rows. Test in Task 3 (`mergeRun` is idempotent) and Task 6 (`shouldLook` reads the latest `plan_runs` for the trip, whoever ran it).
3. **The model returns too many ideas, an idea with no source, or an unknown part:** extras are dropped, the rest are kept, and the run is still `ok`. Test in Task 3.
4. **The hotel or a leg changes after a run:** the next day's run updates open suggestions in place, by `key`, and never re-adds a kept or dropped one. Test in Task 3.
5. **The allowance is used up mid-talk:** the talk bar shows the refusal's words, and the trip stays usable. Test in Task 6 (`TalkReply.refused`).

---

### Task 1: Tables, privacy and allowance route

**Files:**
- Create: `supabase/migrations/20261219120000_plan_suggestions.sql`
- Modify: `supabase/functions/_shared/aiUsage.ts` (add `'plan-helper'` to `GuardedAiRoute`), and the allowance's route list in SQL if it enumerates routes (see `20261015110000_ai_allowance_all_interactive_routes.sql`). Add the route in the same migration.
- Test: `supabase/tests/plan_suggestions_rls.sql` (a rollback-transaction script)

**Interfaces:**
- Produces: the tables below, and the `'plan-helper'` route.

`plan_suggestions`:
`id uuid pk default gen_random_uuid()`, `user_id uuid not null default auth.uid() references auth.users`, `task_id uuid not null references tasks(id) on delete cascade`, `scope text not null default 'individual' check (scope in ('individual','couple','compound'))`, `part text not null check (part in ('there','stay','eat','todo','people','before','away','packing'))`, `kind text not null check (kind in ('needs_you','idea','checklist','note'))`, `key text not null`, `payload jsonb not null`, `status text not null default 'open' check (status in ('open','kept','dropped','done'))`, `reason text`, `kept_ref uuid`, `run_id uuid not null`, `created_at timestamptz default now()`, `updated_at timestamptz default now()`, `unique (task_id, scope, key)`. Index on `(task_id)`.

`plan_runs`:
`id uuid pk`, `task_id uuid not null references tasks(id) on delete cascade`, `user_id uuid not null default auth.uid()`, `scope text not null`, `status text not null check (status in ('running','ok','limited','failed'))`, `error text`, `started_at timestamptz default now()`, `finished_at timestamptz`. Index on `(task_id, started_at desc)`.

RLS on both:
- select and update: own, or (`scope in ('couple','compound')` and `user_id in (select public.my_household_user_ids())`)
- insert: `user_id = auth.uid()`
- delete: own

- [ ] **Step 1: Write `supabase/tests/plan_suggestions_rls.sql`.** Inside `begin … rollback`:
  - As user A (`set local role authenticated` plus `request.jwt.claims`), insert a compound and an individual suggestion on one of A's compound tasks.
  - Switch claims to household member B: B selects 1 row (the compound one), and B's update of the individual row affects 0 rows.
  - Switch to an outside user C: C selects 0 rows.
  - `raise exception` on any mismatch.
- [ ] **Step 2: Run it before the migration:** `~/.claude-worktrees/symphonyOS/one-town/.superpowers/sql.sh supabase/tests/plan_suggestions_rls.sql`. Expected: an error that relation `plan_suggestions` does not exist.
- [ ] **Step 3: Write the migration**, with the tables, indexes, the RLS above, an `updated_at` trigger in the project's existing style, and the allowance route.
- [ ] **Step 4: Apply the migration to production** (approved), using the project's Management API route (memory `reference_supabase_management_token`). Re-run the RLS script. Expected: completes with no exception. Use the owner's and the spouse's real user ids from `household_members`, and any non-member for C.
- [ ] **Step 5: Commit** (`Helpers: suggestions and runs tables, private by the same rules as tasks`).

### Task 2: Household memory

**Files:**
- Modify: `supabase/functions/_shared/remember.ts`
- Test: `supabase/functions/_shared/remember.test.ts` (create it if missing; follow the fake-`Db` style of other `_shared` tests)

**Interfaces:**
- Produces:
  - `export const HOUSEHOLD_TITLE = 'What our household knows'`
  - `readHousehold(db: Db): Promise<string>`: merges every visible note with that title and `scope = 'compound'`, de-duplicated, capped at `MAX_KNOWN`
  - `rememberHousehold(db: Db, userId: string, fact: string): Promise<{ ok: true; known: string } | { ok: false; error: string }>`: appends to the oldest visible household note, or inserts one with `scope: 'compound'`
  - `readKnownFor(db: Db, userId: string): Promise<string>`: returns `"Household:\n…\nYou:\n…"` from both layers, omitting empty ones

- [ ] **Step 1: Write the failing tests:**
  - `rememberHousehold` inserts `{ title: HOUSEHOLD_TITLE, scope: 'compound' }` when there is none, and appends a line when there is.
  - The same fact twice is kept once (reuse `addLine`).
  - `readHousehold` merges two members' notes without duplicates.
  - `readKnownFor` labels both layers and leaves out an empty one.
- [ ] **Step 2: Run** `npx vitest run supabase/functions/_shared/remember.test.ts`. Expected: FAIL (the functions aren't defined).
- [ ] **Step 3: Implement** the three functions in `remember.ts`, keeping `remember`/`readKnown` unchanged.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 3: Suggestion rules (validate, scope, merge)

**Files:**
- Create: `supabase/functions/plan-helper/suggestions.ts`
- Test: `supabase/functions/plan-helper/suggestions.test.ts`

**Interfaces:**
- Produces (types are exported):
```ts
export type Part = 'there'|'stay'|'eat'|'todo'|'people'|'before'|'away'|'packing'
export type Kind = 'needs_you'|'idea'|'checklist'|'note'
export type Source = { id: string; table: 'tasks'|'notes'|'lists'|'school_messages'|'routines'|'web'; label: string; date?: string; scope?: 'individual'|'couple'|'compound' }
export type Action = { kind: 'move_task'; taskId: string; to: string; label: string } | { kind: 'set_hotel'; label: string } | { kind: 'ack'; label: string }
export type ChecklistGroup = { name: string; private?: boolean; items: { text: string; tag?: string }[] }
export type Incoming = { key: string; part: Part; kind: Kind; title: string; why?: string; fit?: string; link?: string; sources: Source[]; actions?: Action[]; groups?: ChecklistGroup[]; private?: boolean }
export type Row = { key: string; part: Part; kind: Kind; scope: 'individual'|'couple'|'compound'; payload: Omit<Incoming,'key'|'part'|'kind'|'private'> }
export function validate(raw: unknown): { items: Incoming[]; dropped: string[] }
export function scopeFor(item: Incoming, tripScope: 'individual'|'couple'|'compound'): Row['scope']
export function toRows(items: Incoming[], tripScope: Row['scope']): Row[]   // splits private checklist groups into their own row, key + ':private', scope 'individual'
export function mergeRun(existing: { key: string; scope: string; status: string }[], incoming: Row[]): { upsert: Row[]; removeKeys: { key: string; scope: string }[] }
```

- [ ] **Step 1: Write the failing tests** (these pin Review Focus 3 and 4):
  - `validate` keeps the first 3 ideas of a part and drops the 4th. It drops an idea with no `why` or no `sources`, and anything with an unknown `part` or `kind`. It names each drop in `dropped`.
  - `scopeFor`: a source with `scope: 'individual'` gives `individual`; `private: true` gives `individual`; otherwise it takes the trip's scope.
  - `toRows`: a packing checklist with a `{ name: 'Just you', private: true }` group gives two rows. The private one has key `pack:private` and scope `individual`, and the shared one doesn't contain that group.
  - `mergeRun`:
    - never upserts a key whose existing status is `kept`, `dropped` or `done`
    - upserts open and new rows
    - returns open rows absent from `incoming` in `removeKeys`
    - running the same incoming twice yields the same `upsert` and an empty `removeKeys`
- [ ] **Step 2: Run** `npx vitest run supabase/functions/plan-helper/suggestions.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `suggestions.ts` (pure, no I/O).
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 4: Trip context and the travel skill

**Files:**
- Create: `supabase/functions/plan-helper/context.ts`, `supabase/functions/plan-helper/travel.ts`
- Test: `supabase/functions/plan-helper/context.test.ts`, `supabase/functions/plan-helper/travel.test.ts`

**Interfaces:**
- Consumes: `readKnownFor` (Task 2), the `Source` type (Task 3).
- Produces:
  - `loadTripContext(db, userId: string, taskId: string, today: string): Promise<TripContext | null>`. It returns null when the task is missing or has no `scheduled_for`, or when the trip is over (`ends_on ?? scheduled_for` is before today).
  - `TripContext = { trip: { id, title, first: string, last: string, location: string | null, scope }, legs: Leg[], sameDays: Item[], routines: Item[], school: Item[], pastLists: { id, title, items: string[] }[], known: string, today: string }`. Every `Item` carries `id`, `title`, `date?` and `scope` so sources can be scoped.
  - `TRAVEL_SKILL: string` (the system prompt) and `lookMessages(ctx: TripContext): { system: string; user: string }`. Include `SAVE_TOOL`, a tool named `save_suggestions` whose input is `{ items: Incoming[] }`.

Reads, all through the user's RLS client:
- the trip task, and its children with `scheduled_for` (the legs)
- incomplete tasks whose day falls in `[first, last]`, excluding the trip and its children
- routines active on those weekdays
- school messages from the last 21 days (the same table `symphony_school_messages` uses)
- lists whose title matches `/pack|leaving|travel|kit/i`, with their item text
- `readKnownFor`

- [ ] **Step 1: Write the failing tests:**
  - `context.test.ts`: with a fake `Db`, a dated compound trip returns legs sorted by time, and `sameDays` excludes the trip's own children. A trip with no `scheduled_for` returns null. A trip that ended yesterday returns null.
  - `travel.test.ts`:
    - `lookMessages` puts each fact in the user message with its id, scope and date.
    - `TRAVEL_SKILL` contains these rule phrases verbatim: `Newest source wins`, `Standing arrangements are not issues`, `At most 3 ideas per part`, `Zero is better than padding`, `start from their past lists`, `Health items go in a private group`.
    - The fixture uses Liam, Mia and "the dog".
- [ ] **Step 2: Run** `npx vitest run supabase/functions/plan-helper/context.test.ts supabase/functions/plan-helper/travel.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **`TRAVEL_SKILL`:** adapt `.superpowers/trip-test/prompt.md` in the date-ranges worktree. It holds the rules and the output contract; family details stay out of the repo. Add the parts mapping and the instruction to call `save_suggestions` once with every item.
  - **The `key` contract:** stable keys, `pack` and `leave` for the two checklists, `there:leave-by` and similar for logistics, and slug keys for ideas.
  - **Needs-you actions:** limited to `move_task` (with the task id from the facts), `set_hotel` and `ack`.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 5: The `plan-helper` function (look and talk)

**Files:**
- Create: `supabase/functions/plan-helper/index.ts`, `supabase/functions/plan-helper/handler.ts`, `supabase/functions/plan-helper/talk.ts`
- Test: `supabase/functions/plan-helper/handler.test.ts`, `supabase/functions/plan-helper/talk.test.ts`

**Interfaces:**
- Consumes: Tasks 2–4. Use `guardedAiFetch(db, 'plan-helper')` and `AiUsageError`, the way `symphony-agent/index.ts:1468` does.
- Produces:
  - **HTTP POST**, with the user's `Authorization` header (`verify_jwt` on). The body is `{ action: 'look', taskId, today }` or `{ action: 'talk', taskId, today, messages: { role: 'user'|'assistant'; content: string }[] }`.
  - **`look` responds** `{ ok: true, runId, count }`, or `{ ok: false, code, error }` (with HTTP 200 for allowance refusals, so the app can show the words).
  - **`talk` responds** `{ ok: true, reply: string, changed: boolean }`, or `{ ok: false, code, error }`.
  - **`talk` tools** (in `talk.ts`, which exports `TALK_TOOLS` and `applyTalkTool(db, ctx, name, input): Promise<{ result: string; changed: boolean }>`):
    - `rewrite_suggestion { key, title?, why?, fit?, groups? }`: open rows only
    - `drop_suggestion { key, reason }`
    - `add_checklist_item { key, group, text }` and `remove_checklist_item { key, text }`
    - `set_hotel { text }`: sets the trip task's `location`
    - `remember { fact, household: boolean }`: `rememberHousehold` or `remember`
  - **The talk system prompt** includes the rule: a correction that reads as lasting gets "Just this trip, or always?" and calls `remember` only after the person answers "always". `household` is true when the trip's scope isn't `individual`.

Behaviour:
- **`look`:**
  1. Insert a `plan_runs` row with status `running`.
  2. `loadTripContext`. If it returns null, finish `ok` with count 0.
  3. Call the model with `web_search` (`max_uses: 5`) and `SAVE_TOOL`.
  4. Run `validate`, `toRows` and `mergeRun`, then write it (upsert on `(task_id, scope, key)` with the new `run_id`, and delete `removeKeys`).
  5. Finish the run `ok`. On `AiUsageError` it's `limited`; on any other error it's `failed`.
- **`talk`:** up to 6 tool turns. `changed` is true if any tool changed data.

- [ ] **Step 1: Write the failing tests** with a fake fetch and a fake `Db`:
  - A look whose model output contains 4 ideas in one part writes 3 rows and ends the run `ok`.
  - An `AiUsageError` from the guarded fetch ends the run `limited` and responds `{ ok: false, code: 'ai_…' }`.
  - A look on an undated task responds `{ ok: true, count: 0 }` and never calls the model.
  - `applyTalkTool('remember', { fact, household: true })` writes the household note. `rewrite_suggestion` on a kept row returns an error result and `changed: false`.
- [ ] **Step 2: Run** `npx vitest run supabase/functions/plan-helper`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** `handler.ts` (testable, with fetch and db injected), `talk.ts`, and `index.ts` (Deno serve wiring: CORS headers as in `symphony-agent`, and the user client from the request's JWT).
- [ ] **Step 4: Run** `npx vitest run supabase/functions/plan-helper supabase/functions/_shared/remember.test.ts`. Expected: PASS.
- [ ] **Step 5: Deploy** `supabase functions deploy plan-helper --use-api --project-ref mwadppyrqzuzgstmwpuy` (approved). Then smoke-test: an unsigned POST returns 401.
- [ ] **Step 6: Commit.**

### Task 6: iPhone/Mac data layer

**Files:**
- Create: `apple/SymphonyOS/SymphonyOS/Town/Core/PlanHelper.swift`
- Test: `apple/SymphonyOS/SymphonyOSTests/PlanHelperTests.swift`

**Interfaces:**
- Consumes: Task 5's HTTP contract and Task 1's tables (read with the global `supabase` client).
- Produces:
```swift
struct PlanSuggestion: Decodable, Identifiable { let id: UUID; let taskId: UUID; let part: String; let kind: String; let key: String; let scope: String; var status: String; let payload: Payload
  struct Payload: Decodable { let title: String; let why: String?; let fit: String?; let link: String?; let actions: [Action]?; let groups: [Group]? }
  struct Action: Decodable { let kind: String; let taskId: UUID?; let to: String?; let label: String }
  struct Group: Decodable { let name: String; let isPrivate: Bool?; let items: [Item] } // CodingKeys: private → isPrivate
  struct Item: Decodable { let text: String; let tag: String? } }
enum LookResult: Equatable { case ok, limited(String), failed }
struct TalkReply: Equatable { let text: String; let changed: Bool; let refused: Bool }
enum PlanHelper {
  static func shouldLook(first: Date?, last: Date?, lastRun: Date?, now: Date) -> Bool   // dated, not over, and no run since local midnight
  static func suggestions(trip: UUID) async throws -> [PlanSuggestion]
  static func lastRun(trip: UUID) async -> (date: Date, status: String)?
  static func look(trip: UUID, now: Date) async -> LookResult
  static func talk(trip: UUID, messages: [(role: String, text: String)], now: Date) async -> TalkReply
  static func setStatus(_ id: UUID, _ status: String, reason: String?) async throws
  static func keepChecklist(_ s: PlanSuggestion, tripTitle: String, ownerId: UUID, shared: Bool) async throws -> UUID // creates lists + list_items (visibility family when shared, else self), sets status kept + kept_ref
}
```
Requests mirror `SymphonyAgent.send`: the bearer token from `supabase.auth.session`, plus the `apikey` header.

- [ ] **Step 1: Write the failing tests:**
  - `shouldLook` is false with no `first`, false when `last` is before today, false when `lastRun` is today at 06:00 and now is 09:00, and true when `lastRun` was yesterday.
  - `PlanSuggestion` decodes a fixture JSON with a private group (`"private": true`).
  - `TalkReply` from a body of `{ "ok": false, "code": "ai_limit", "error": "…" }` gives `refused == true`, with the text set to the error's words.
- [ ] **Step 2: Run** `xcodebuild test -scheme SymphonyOS -destination 'platform=iOS Simulator,name=iPhone 17' -only-testing:SymphonyOSTests/PlanHelperTests`. Check booted simulators first: at most two, and shut down any you boot. Expected: FAIL (doesn't compile).
- [ ] **Step 3: Implement** `PlanHelper.swift`. Add `TalkReply.from(data:)` as an internal static for the test.
- [ ] **Step 4: Run the test command again.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 7: The trip view (Needs you, dashed suggestions, checklists, talk bar, memory)

**Files:**
- Create: `apple/SymphonyOS/SymphonyOS/Town/Views/TripHelperViews.swift`
- Modify: `apple/SymphonyOS/SymphonyOS/Town/Views/StationRooms.swift` (`TripUnfold`), and the Station room view that lists trips (find it with `grep -rn "TripUnfold(" apple/`)
- Test: extend `PlanHelperTests.swift` with grouping logic

**Interfaces:**
- Consumes: Task 6.
- Produces: `PlanHelper.grouped(_ s: [PlanSuggestion]) -> (needsYou: [PlanSuggestion], byPart: [String: [PlanSuggestion]])`, which leaves out `dropped` and puts `needs_you` first, in payload order.

Layout, matching the mockup (https://claude.ai/artifact/Y97DZcuQZwD8sFtVJ6KPtT):
- **Needs you:** a dashed box above the parts sheet: "Symphony looked into this trip", the count line, and each item with its action buttons.
  - `move_task`: `writer.put(task, on: date)`, then `setStatus(done)`.
  - `set_hotel`: a text field that sets `trip.task.location` like `TripUnfold.add(.stay)`, then `setStatus(done)`.
  - `ack`: `setStatus(done)`.
- **Inside each open part:** idea cards, dashed, with "Why you" in `#1b6a64`, Keep and Not this.
  - Keep creates a child task: `writer.add(title, when: .later, place: part.room ?? trip.task.place, sharing:)`, with `parentTaskId` set to the trip, then `setStatus(kept)`.
  - Not this shows four reason chips ("Too pricey", "Not their thing", "Already have plans", "Not on a travel day"), then `setStatus(dropped, reason:)`, then a one-line receipt with Undo (`setStatus(open)`).
- **Checklist cards:** groups with item rows, × to remove an item (through `talk` with "Leave off <item>", which uses `remove_checklist_item`), and "Add all N to the trip", which calls `keepChecklist` and then shows solid with "Open the list".
- **Part summaries:** a part with open suggestions shows "N from Symphony" when the person has nothing there.
- **Talk bar,** pinned at the bottom of the trip view: "Talk about this trip". Messages stay local (in `@State`), with the last few shown above the bar. After a reply with `changed`, reload the suggestions. A refused reply shows its words.
- **"What Symphony remembers":** reads both memory notes through supabase-swift (titles from Task 2) and shows them as lines. Editing stays in Notes for phase 1.
- **Look triggers:**
  - When `TripUnfold` appears, if `shouldLook`, show "Looking into this trip…" in the Needs-you box and call `look`.
  - When the Station room appears, do the same for each upcoming trip, sequentially.
  - `limited` shows "Couldn't look into this yet" with the refusal's words and Retry. `failed` shows "Couldn't look into this yet" with Retry.

- [ ] **Step 1: Write the failing test:** `grouped` puts `needs_you` rows in `needsYou`, leaves out dropped rows, and keeps the payload order within each part.
- [ ] **Step 2: Run** the Task 6 test command with `-only-testing:SymphonyOSTests/PlanHelperTests`. Expected: FAIL.
- [ ] **Step 3: Implement** `grouped`, `TripHelperViews.swift`, and the `TripUnfold` and Station wiring.
- [ ] **Step 4: Run the tests again.** Expected: PASS. Then build the Mac target: `xcodebuild -scheme SymphonyOS -destination 'platform=macOS' build`. Expected: BUILD SUCCEEDED.
- [ ] **Step 5: Check visually** in the simulator (iPhone, then a narrow size) on the real trip, signed in as the owner: Needs you, the packing checklist, ideas, a talk turn ("we're driving, not the train"), and "Always". Compare it side by side with the mockup. Take screenshots into `.superpowers/shots/`.
- [ ] **Step 6: Commit.**

### Task 8: Ship and verify

**Files:** none new. The memory files are outside the repo.

- [ ] **Step 1:** Rebase `claude/helpers-design` onto a freshly fetched `origin/main`. Run `npx tsc -p tsconfig.app.json`, `npx vitest run`, and `npm run lint`. Expected: clean, apart from known existing warnings.
- [ ] **Step 2: Run the spec's "Done when" checks on production:**
  - The real trip run gives:
    - the right leave-by time
    - no flag about a standing arrangement (the fact is in household memory first, saved with `rememberHousehold` in plain words for this household)
    - the clash with a job at home, unless it has already been moved
    - "no hotel" under Needs you
    - a full packing list from the past packing list
    - at most 3 ideas per part, each with a sourced why-you
  - Re-run `supabase/tests/plan_suggestions_rls.sql` against production as the two real household accounts.
- [ ] **Step 3:** Push to `main` through the pre-push checks, never bypassing them. Confirm Vercel succeeded and that Xcode Cloud started a build for the iPhone. Release the Mac app with `town-centre/.superpowers/go-mac.sh` and `finish-mac.sh`, bumping `V`.
- [ ] **Step 4:** Update the memory notes (the town and trip-agent files, plus the MEMORY.md line), then report to the owner what's live and what wasn't verified.
