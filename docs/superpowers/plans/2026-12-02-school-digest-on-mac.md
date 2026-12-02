# School Digest on Scott's Laptop — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Fly worker stores school messages in Symphony. A 5 pm launchd
job on Scott's laptop runs `claude -p`, which:

- adds homework and notices for the wall,
- adds, updates, or deletes its own events on the family calendar,
- emails Scott and Iris, and
- marks the messages handled.

**Architecture:**
- A new table `school_feed_messages` holds the raw messages. The worker
  writes to it with the service role.
- Six new Symphony MCP tools act as the signed-in person, under row-level
  security. They live in `_shared/symphony-tools/school.ts` and reach the job
  through the hosted connector.
- A user-level Claude Code skill tells Claude what to do. A shell script plus
  a launchd plist runs it and reports failures.
- `school-feed-check` gains a check for messages that are stuck unhandled.

**Tech Stack:**
- TypeScript (Node worker, and Deno edge functions shared with Node via tsx)
- Supabase Postgres with RLS
- vitest
- bash and launchd
- Claude Code headless (`claude -p`) with the claude.ai Gmail and Google
  Calendar connectors

**Spec:** `docs/superpowers/specs/2026-12-02-school-digest-on-mac-design.md`

## Global Constraints

- **Homework rules** are exactly those of `school-digest/lib/homework.ts`:
  - `planHomework`
  - `MIN_CONFIDENCE` 0.6
  - one row per child for papers
  - next school day when no due date is given
  - the dedupe against open homework, and against papers that are open or
    were finished in the last 30 days
- **The Symphony tools use `ctx.db` only**, which carries the signed-in
  person's token. They never create a service-role client. Only the Fly
  worker writes with the service role.
- **Mail** goes only to the addresses in the job's env file, Scott and Iris.
  It never goes to the Symphony inbound address. During the trial it goes to
  Scott only.
- **Calendar writes** go only to "Scott and Iris shared family calendar":
  - no guests
  - updates and deletes only for events listed by
    `symphony_list_school_events`
  - every new event's description ends with "Added by the school digest"
- **Trial = dry run.**
  - Write nothing: no homework, notices, events, `school_digests`, or
    handled marks.
  - Email Scott only, with what would be added.
  - Pass bar: three school days in a row.
- **Production changes need Scott's OK first:** DDL, edge function deploys,
  `fly deploy`, `fly secrets`, and pushing to main.
- Node is `$HOME/.nvm/versions/node/v22.14.0/bin`. Run tests with
  `npx vitest run <path>`, never `npm test`, which watches.

## Review Focus

1. **A run that dies halfway** (for example, after homework but before the
   email): the next run must re-read the same messages and add nothing
   twice. The handled mark is the last step, and the tools dedupe. Pinned in
   Task 4: `add_homework twice adds nothing the second time` and
   `post_notice skips a repeat`.
2. **The laptop is closed for several days:** one run covers every unhandled
   message, oldest first, and dates are resolved against each message's own
   day, not today. Pinned in Task 4 (`school_messages returns oldest first
   across days`) and in the skill text (Task 7).
3. **A kid's login or the wall reads the raw messages:** they must be
   denied. Pinned in Task 2's two-account check.
4. **The worker restarts with messages already stored:** re-inserting them
   is a no-op, not a crash. Pinned in Task 5: `storeMessages ignores
   messages already stored`.
5. **A message moves an event a person entered** (not in
   `school_digest_events`): Claude must not edit it. Pinned in Task 7's skill
   text and in the Task 8 dry-run review.

---

### Task 1: Prove the unattended connectors, and connect the hosted Symphony connector

Checked 2026-12-02: a `claude -p` run from `/tmp` loads two Gmail
connectors:

- `mcp__claude_ai_Gmail__*`
- `mcp__claude_ai_Gmail_7aaddb43__*`

It also loads `mcp__claude_ai_Google_Calendar__*`, but **no Symphony
tools**.

**Files:** none (setup and findings only). Record the findings in Task 7's
`school-digest.env.example`.

- [ ] **Step 1: Scott adds the hosted Symphony connector**
  - In claude.ai → Settings → Connectors, add a custom connector with the URL
    `https://mwadppyrqzuzgstmwpuy.supabase.co/functions/v1/symphony-mcp`.
  - Sign in as Scott.
  - Expected: a new headless run lists `mcp__claude_ai_<name>__symphony_*`
    tools. Note the exact prefix.
- [ ] **Step 2: Find out which Gmail connector is Scott's personal account**
  - Run a headless check:

    ```bash
    cd /tmp && claude -p "Call search_threads on each Gmail connector with query 'in:sent' and max 1; report each connector prefix and the From address. Do not send anything." --allowedTools "mcp__claude_ai_Gmail,mcp__claude_ai_Gmail_7aaddb43"
    ```

  - Expected: one prefix reports smkaufman@gmail.com. That prefix is
    `GMAIL_PREFIX`.
- [ ] **Step 3: Find the family calendar id, without writing anything**
  - Use `list_calendars` headless, with the Calendar connector allowed.
  - Expected: the id of "Scott and Iris shared family calendar". That id is
    `FAMILY_CALENDAR_ID`.
- [ ] **Step 4: Stop if either connector fails to load headless.**
  - In that case, go back to the spec's fallback (hosted send and calendar
    tools) and re-plan.

### Task 2: Migration — messages, digest events, finish function

**Files:**
- Create: `supabase/migrations/20261202120000_school_digest_on_mac.sql`
- Create: `supabase/migrations/rollback/20261202120000_school_digest_on_mac.down.sql`
- Test: `tests/sql/school_digest_on_mac.rls.sql`, a rollback-transaction
  script. This follows the project's two-account pattern: one execute_sql
  call with `set local role authenticated` and `request.jwt.claims` for each
  account, then `rollback`.

**Interfaces — Produces:**
- **Table `public.school_feed_messages`:**
  - Columns:

    ```
    id uuid pk default gen_random_uuid()
    household_id uuid not null → households on delete cascade
    user_id uuid not null → auth.users on delete cascade
    connector text not null check in ('whatsapp','classdojo')
    source_key text not null
    source_label text not null
    message_key text not null
    sent_at timestamptz not null
    sender text not null
    text text not null
    handled_at timestamptz
    created_at timestamptz not null default now()
    ```

  - `unique (source_key, message_key)`
  - Index on `(household_id, handled_at, sent_at)`.
  - RLS: select to authenticated using `school_mail_can_review(household_id)`.
  - No insert, update, or delete policies.
  - `revoke all … from anon, authenticated; grant select … to authenticated`.
- **Table `public.school_digest_events`:**
  - Columns:

    ```
    id uuid pk
    household_id uuid not null
    created_by uuid not null default auth.uid()
    calendar_id text not null
    event_id text not null
    event_date date not null
    title text not null
    source_quote text
    status text not null default 'active' check in ('active','deleted')
    created_at timestamptz
    updated_at timestamptz
    ```

  - `unique (calendar_id, event_id)`
  - RLS: select, insert, and update allowed when
    `school_mail_can_review(household_id)`. Insert also requires
    `created_by = auth.uid()`.
- **Function `public.finish_school_digest(p_digest_date date, p_date_label text, p_sections jsonb, p_to_do_count int, p_message_ids uuid[]) returns uuid`:**
  - `security definer`, `set search_path = public, pg_temp`.
  - It resolves the caller's active household from `household_members`.
  - It raises `'not allowed'` unless `school_mail_can_review(household)`.
  - It inserts one `school_digests` row with `user_id = auth.uid()`.
  - It sets `handled_at = now()` on the listed messages of that household
    where `handled_at is null`.
  - It returns the digest id.
  - `revoke … from public, anon; grant execute … to authenticated`.

- [ ] **Step 1: Write the RLS check script**
  - Its assertions:
    - (a) Scott's account selects a seeded message.
    - (b) A child-display or kid-login account in the same household selects
      0 rows.
    - (c) A user in another household selects 0 rows.
    - (d) `finish_school_digest` called as the kid raises `not allowed`.
    - (e) Called as Scott, it returns an id, and the seeded message has
      `handled_at` set.
    - (f) A second call with the same ids leaves `handled_at` unchanged.
  - Seed inside the transaction as `postgres`, then switch roles.
- [ ] **Step 2: Write the migration and rollback SQL** per the Interfaces
  above. Model the policy style on
  `20261103120000_school_digests.sql`.
- [ ] **Step 3: Get Scott's OK, then apply the migration to production**
  with `mcp__supabase__apply_migration` (DDL goes through Scott).
- [ ] **Step 4: Run the RLS script with `mcp__supabase__execute_sql`.**
  - Expected: every assertion row reads `ok`, and the transaction rolls
    back.
- [ ] **Step 5: Commit**: `git commit -m "School digest on Mac: messages table, digest events, finish function"`

### Task 3: One shared loader for the homework context

`school-digest/index.ts` (`postKidsWork`, lines ~165–205) reads the
household, the time zone, the roster, and the existing homework inline. The
new tool needs the same read, so it moves to one place.

**Files:**
- Create: `supabase/functions/_shared/schoolHomework.ts`
- Create: `supabase/functions/_shared/schoolHomework.test.ts`
- Modify: `supabase/functions/school-digest/index.ts`, so `postKidsWork`
  calls the loader.
- Move: `planHomework`, `nextSchoolDay`, `HomeworkItem`, and `HomeworkRow`
  stay exported from `school-digest/lib/homework.ts`. The new module imports
  them; only the loader is new.

**Interfaces — Produces:**

```ts
export interface HomeworkContext {
  householdId: string
  timezone: string
  today: { ymd: string; weekday: string }
  members: Member[]          // core roster, deduped by name, isChild rule as today
  userIds: string[]          // active household members
  existing: ExistingHomework[] // open homework + papers open/finished in last 30 days
}
export async function loadHomeworkContext(db: SupabaseClient, userId: string, now: Date): Promise<HomeworkContext | null> // null = no household
```

- [ ] **Step 1: Write the failing tests** in `schoolHomework.test.ts`,
  using a fake db with canned rows:
  - `loads the roster with children marked and duplicate names dropped`
  - `reads papers finished in the last 30 days but not older ones`: assert
    that the `or` filter string contains `completed_at.gte.` and
    `dismissed_at.gte.` with the date 30 days before `now`.
  - `returns null when the user has no active household`
  - `today is the household's day, not UTC`: now `2026-12-03T02:30:00Z`
    with tz `America/New_York` gives ymd `2026-12-02` and weekday
    `Wednesday`.
- [ ] **Step 2: Run** `npx vitest run supabase/functions/_shared/schoolHomework.test.ts`.
  Expected: FAIL (module missing).
- [ ] **Step 3: Implement `loadHomeworkContext`** by lifting the queries
  out of `postKidsWork` unchanged. Then make `postKidsWork` call it.
- [ ] **Step 4: Run** the new tests and
  `npx vitest run supabase/functions/school-digest`. Expected: all PASS.
- [ ] **Step 5: Commit**: `git commit -m "School digest: one loader for the homework context"`

### Task 4: Six school tools for the Symphony MCP

**Files:**
- Create: `supabase/functions/_shared/symphony-tools/school.ts`, exporting
  `registerSchoolTools(server, ctx)` and `SCHOOL_TOOL_NAMES`.
- Modify: `supabase/functions/_shared/symphony-tools/register.ts`. Append
  `...SCHOOL_TOOL_NAMES` to `SYMPHONY_TOOL_NAMES`, and call
  `registerSchoolTools(server, ctx)` at the end of `registerSymphonyTools`.
- Modify: `supabase/functions/_shared/symphony-tools/register.test.ts`. The
  tool count goes from 25 to 31.
- Test: `supabase/functions/_shared/symphony-tools/school.test.ts`. Reuse
  the `recordingDb` and `connect` helpers; move them to a `testkit.ts`
  beside them if both files need them, and add `rpc` recording.

**Interfaces — Consumes:** `loadHomeworkContext` (Task 3); `planHomework`
and `HomeworkItem` from `school-digest/lib/homework.ts`; `itemsMatch` from
`extract-email/lib/plan.ts`; and the Task 2 tables and function.

**Interfaces — Produces** (tool names and inputs, all zod):

| Tool | Input | Returns |
|---|---|---|
| `symphony_school_messages` | `since_hours?: number` (dry run; also includes handled rows newer than that) | `{ today, timezone, children: {id,name}[], sources: [{label, connector, messages: [{id, sent_at, sender, text}]}] }`, oldest first, at most 500 messages |
| `symphony_add_homework` | `items: HomeworkItem[]`, `dry_run?: boolean` | `{ added: {title, for, due, kind}[], skipped: {title, reason:'duplicate'\|'low confidence'\|'no child'}[] }` |
| `symphony_post_notice` | `text`, `child_id?: string` (null = everyone), `sender_label`, `dry_run?` | `{ posted: boolean, reason?: 'duplicate' }` |
| `symphony_list_school_events` | `days_back?: number` (default 60) | active `school_digest_events` rows |
| `symphony_record_school_event` | `calendar_id, event_id, event_date, title, source_quote?, status: 'active'\|'deleted'` | upsert on `(calendar_id, event_id)` |
| `symphony_finish_school_digest` | `digest_date, date_label, sections: DigestSection[], message_ids: uuid[]` | `{ digest_id }` via `ctx.db.rpc('finish_school_digest', …)`, with `to_do_count` = the sum of `toDo` lengths |

A notice counts as a duplicate when `itemsMatch(text, existing.text)`
matches an existing notice for the same `family_member_id` with
`received_on` in the last 14 days. Notices insert with `user_id: ctx.userId`
and `received_on` set to the household's today.

- [ ] **Step 1: Write the failing tests:**
  - `lists every tool`: the count is 31 and the order equals
    `SYMPHONY_TOOL_NAMES` (in `register.test.ts`).
  - `school_messages returns unhandled messages oldest first across days,
    grouped by source`: assert `.is('handled_at', null)` and
    `.order('sent_at', {ascending: true})`.
  - `add_homework writes planHomework rows as the signed-in person`: the
    insert has `user_id: 'u-1'`, `category: 'homework'`, `needed_on`, and
    `scheduled_for: '<due>T12:00:00.000Z'`.
  - `add_homework twice adds nothing the second time`: the second call's
    fake `existing` includes the first call's rows, so the second call
    returns `added: []`, gives `skipped[0].reason` `'duplicate'`, and makes
    no insert.
  - `add_homework dry_run inserts nothing but reports what it would add`
  - `post_notice skips a repeat for the same child within 14 days`
  - `post_notice dry_run inserts nothing`
  - `record_school_event upserts on calendar_id,event_id`
  - `finish_school_digest calls the rpc with to_do_count summed from
    sections`
- [ ] **Step 2: Run**
  `npx vitest run supabase/functions/_shared/symphony-tools`. Expected:
  the new tests FAIL.
- [ ] **Step 3: Implement `school.ts`** per the table. Tool descriptions
  are written for Claude: each says when to use the tool, and that dry-run
  writes nothing.
- [ ] **Step 4: Run** the same command. Expected: all PASS. Also run
  `npx tsc -p tsconfig.app.json --noEmit` and
  `npx vitest run supabase/functions/symphony-mcp`. Expected: PASS. The
  hosted function must still resolve its imports; the relative imports
  added here need no `deno.json` change.
- [ ] **Step 5: Commit**: `git commit -m "Symphony MCP: school digest tools"`

### Task 5: The worker stores every message, and the old email becomes optional

**Files:**
- Create: `connectors/src/store.ts` and `connectors/src/store.test.ts`
- Modify: `connectors/src/buffer.ts`: add `peek(sourceKey): ConnectorMessage[]`, which returns a copy.
- Modify: `connectors/src/config.ts` and `connectors/src/types.ts`: add
  `digestMode: 'both' | 'table'` from env `DIGEST_MODE`, defaulting to
  `'both'`, plus `householdId` (looked up once at boot from
  `household_members`, active, by `userId`).
- Modify: `connectors/src/index.ts`:
  - Every tick, call `storeMessages`.
  - On the flush-hour tick, keep the ClassDojo poll. In `'both'` mode, also
    call `flushAll` (today's email). In `'table'` mode, skip `flushAll`.
- Test: `connectors/src/store.test.ts`, `buffer.test.ts`, `config.test.ts`

**Interfaces — Produces:**

```ts
export function messageKey(m: ConnectorMessage): string
  // m.id ? `id:${m.id}` : sha256 hex of `at:${ms}|${sender}|${text}`  (node:crypto)
export async function storeMessages(i: {
  buffer: MessageBuffer; sources: WatchedSource[]; config: Config; highWater: HighWaterStore
  client?: InsertClient  // default: service-role createClient(config.supabaseUrl, config.serviceRoleKey)
}): Promise<{ stored: number; failed: boolean }>
```

Behavior of `storeMessages`:
- It upserts every buffered message of every source with
  `{ onConflict: 'source_key,message_key', ignoreDuplicates: true }`.
- In `'table'` mode, on success it drains the stored messages and advances
  each source's high-water mark to its newest `sent_at`.
- In `'both'` mode it peeks only, so `flushAll` still drains for the email.
- On error it leaves the buffer and the marks alone, logs, and returns
  `failed: true`. It also calls
  `recordHealth(config,'whatsapp',{ok:false,error:'storing messages failed'})`.

- [ ] **Step 1: Write the failing tests:**
  - `messageKey uses the source id when there is one, else a stable content
    hash`
  - `storeMessages upserts every source's messages with ignoreDuplicates`
  - `storeMessages ignores messages already stored`: the fake client
    returns no error for duplicate keys, and stored counts are reported.
  - `table mode drains and advances high-water only after a successful
    insert`
  - `both mode leaves the buffer for the email`
  - `an insert error keeps the buffer and the marks`
  - `DIGEST_MODE defaults to both and rejects other values`
- [ ] **Step 2: Run** `cd connectors && npx vitest run src/store.test.ts src/buffer.test.ts src/config.test.ts`.
  Expected: FAIL.
- [ ] **Step 3: Implement** per the Interfaces and wire it into
  `index.ts`.
- [ ] **Step 4: Run** `cd connectors && npx vitest run`. Expected: all
  PASS.
- [ ] **Step 5: Commit**: `git commit -m "Connectors: store school messages in Symphony; email path optional"`

### Task 6: `school-feed-check` says when messages sit unhandled

**Files:**
- Modify: `supabase/functions/school-feed-check/lib/problems.ts`: add
  `digestStalled`.
- Modify: `supabase/functions/school-feed-check/index.ts`. When env
  `DIGEST_ON_MAC === '1'`, read the oldest unhandled `created_at` per user's
  household and add the problem.
- Test: `supabase/functions/school-feed-check/lib/problems.test.ts`

**Interfaces — Produces:**
`export function digestStalled(oldestUnhandledCreatedAt: string | null, now: Date): Problem | null`.
It returns
`{ key: 'digest-stalled', text: 'School messages have waited over a day for the digest. The laptop job may be off: open the laptop, or check /tmp/school-digest.log.' }`
when the oldest unhandled message is more than 30 hours old. Otherwise it
returns null.

- [ ] **Step 1: Write the failing tests:**
  - `null when nothing is unhandled`
  - `null at 29h`
  - `digest-stalled at 31h`
- [ ] **Step 2: Run** `npx vitest run supabase/functions/school-feed-check`.
  Expected: FAIL.
- [ ] **Step 3: Implement** it, then wire it in behind `DIGEST_ON_MAC`.
  Mailing, quiet hours, and once-per-key already apply.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit**: `git commit -m "School feed check: say when the digest has stalled"`

### Task 7: The laptop job — skill, script, launchd

**Files** (versioned in the repo and installed by a script):
- Create: `tools/school-digest-mac/SKILL.md`: the skill, installed to
  `~/.claude/skills/school-digest/SKILL.md`.
- Create: `tools/school-digest-mac/school-digest.sh`: installed to
  `~/.scotts-world-bin/school-digest.sh`.
- Create: `tools/school-digest-mac/com.scotts-world.school-digest.plist`:
  installed to `~/Library/LaunchAgents/`. `StartCalendarInterval` is
  Hour 17, Minute 30 during the trial (after the old 5 pm email), and
  Minute 0 after the switch. `RunAtLoad` is false.
- Create: `tools/school-digest-mac/school-digest.env.example`:
  - `DRY_RUN=1`
  - `DIGEST_TO=<Scott>`
  - `GMAIL_PREFIX`, `SYMPHONY_PREFIX`, and `FAMILY_CALENDAR_ID` (from
    Task 1)
  - the real file is `~/.scotts-world-bin/school-digest.env`, which is not
    committed
- Create: `tools/school-digest-mac/install.sh`: copies the files, then
  `launchctl bootout`/`bootstrap gui/$(id -u)` the plist, then prints
  `launchctl print` status.
- Create: `tools/school-digest-mac/school-digest.test.sh`: runs the script
  against a stub `claude` on PATH.

**The skill**: the spec's steps 1–7, written as instructions. Fixed points:

- Step 0: read the env values given in the prompt (dry run, recipients,
  prefixes, calendar id).
- **Dates:** resolve each date against the message's own `sent_at`, not
  today.
- **Events:**
  - Before adding one, call `list_events` on the family calendar for that
    day. A same-day event whose title shares the key words counts as
    already there.
  - Before updating or deleting one, call `symphony_list_school_events`.
    Only the ids it lists may be touched.
  - A change to any other event goes in the email under
    "Changed at school — not edited".
- **Never:** reply to or forward any school message, add guests, or send to
  anyone outside the recipients.
- **Dry run:**
  - Pass `dry_run: true` to `add_homework` and `post_notice`.
  - Do not call calendar create, update, or delete, record, or finish.
  - Pass `since_hours: 30` to `school_messages`.
  - The subject starts with "[Trial] ".
- **Email:**
  - Subject: `School digest — <Ddd, Mon D>`.
  - Sections in this order: To do · Added to the calendar · Calendar
    changes · Homework on the wall · Posted to the wall · Good to know ·
    one line of chatter.
- **The last line of output** is exactly one of:
  - `DIGEST_RESULT: sent <n> messages`
  - `DIGEST_RESULT: nothing new`
  - `DIGEST_RESULT: failed <reason>`

**The script**:
- Sources the env file and sets `PATH` as in `morning-briefing.sh`.
- Skips if today's run already succeeded, using a stamp file
  `~/.scotts-world-bin/.school-digest-last-ok` that holds the date.
- Runs:

  ```bash
  claude -p "/school-digest DRY_RUN=$DRY_RUN TO=$DIGEST_TO GMAIL=$GMAIL_PREFIX SYMPHONY=$SYMPHONY_PREFIX CAL=$FAMILY_CALENDAR_ID" --allowedTools "$SYMPHONY_PREFIX,${GMAIL_PREFIX}__send_message,mcp__claude_ai_Google_Calendar"
  ```

  It logs to `/tmp/school-digest.log`.
- **Outcomes:**
  - `sent` or `nothing new`: write the stamp file.
  - Anything else, including no result line or a non-zero exit: send a Mac
    notification and an iMessage to self (the morning-briefing AppleScript)
    containing the last 5 log lines.

- [ ] **Step 1: Write `school-digest.test.sh`**
  - Its cases use a stub `claude` that prints a canned result, and assert:
    - (a) `sent 4 messages` writes the stamp and sends no alert.
    - (b) `failed x` triggers the alert (the stub `osascript` records its
      call) and writes no stamp.
    - (c) Output with no result line triggers the alert.
    - (d) A second run on the same day with the stamp present exits 0
      without calling `claude`.
- [ ] **Step 2: Run** `bash tools/school-digest-mac/school-digest.test.sh`.
  Expected: FAIL (no script).
- [ ] **Step 3: Write the script, plist, env example, install.sh, and
  SKILL.md.**
- [ ] **Step 4: Run** the test again. Expected: 4/4 pass. Also run
  `plutil -lint` on the plist. Expected: OK.
- [ ] **Step 5: Commit**: `git commit -m "School digest: laptop job, skill and launchd"`

### Task 8: Ship the trial (needs Scott's OK)

- [ ] **Step 1:** Rebase on `origin/main` and run the full pre-push suite
  (`tsc -b` plus `vitest run`). Expected: green.
- [ ] **Step 2: With Scott's OK:**
  - Apply the migration (`mcp__supabase__apply_migration`) and rerun
    `tests/sql/school_digest_on_mac.rls.sql` against it.
  - Push the branch to main.
  - Deploy `symphony-mcp`, `school-digest`, and `school-feed-check` with
    `supabase functions deploy <fn> --use-api --project-ref mwadppyrqzuzgstmwpuy`.
  - `cd connectors && fly deploy`, with `DIGEST_MODE` unset (both).
- [ ] **Step 3: Verify the worker**:
  - `fly logs` shows the store step.
  - `select count(*) from school_feed_messages` grows within 10 minutes.
- [ ] **Step 4: Install the job** with `bash tools/school-digest-mac/install.sh`,
  using `DRY_RUN=1` and Scott only as the recipient.
- [ ] **Step 5: Run it once by hand**
  (`~/.scotts-world-bin/school-digest.sh`). Expected:
  - a `[Trial]` email in Scott's inbox
  - `DIGEST_RESULT: sent …` in the log
  - no new tasks, notices, events, or `school_digests` rows (check with
    SQL)
- [ ] **Step 6: Record the trial start** in the memory file
  `school_feed_digest_restarted.md`.

### Task 9: Switch over (after three good trial days, with Scott's OK)

- [ ] **Step 1: Compare** each trial email against the old email, and
  against the homework the old path wrote that day. Count the misses and
  the extras, and report them to Scott.
- [ ] **Step 2: With Scott's OK, in this order:**
  - Mark every trial-period message handled, so the first real run does not
    re-read days of messages the old path already covered (and the stall
    check does not fire at once):
    `update school_feed_messages set handled_at = now() where handled_at is null and created_at < now();`
    (final review, 2026-12-02).
  - In `connectors/fly.toml` `[env]`: `DIGEST_MODE = "table"` and
    `FLUSH_HOURS_LOCAL = "16"` (it is set there, not as a secret), then
    `fly deploy`. ClassDojo is pulled only on the flush hour, so 4 pm puts the day's posts
    in Symphony before the 5 pm run (final review, 2026-12-02).
  - In the env file: `DRY_RUN=0`, with recipients Scott and Iris.
  - Set the plist minute to 0, and reinstall.
  - `supabase secrets set DIGEST_ON_MAC=1`
- [ ] **Step 3: Verify the next 5 pm run:**
  - one email, to both
  - new homework rows tagged "school digest"
  - notices visible on a kid's wall page
  - `school_digest_events` rows match the calendar
  - the messages are marked handled
- [ ] **Step 4: Two weeks later**, propose removing the `school-digest`
  edge function. That is a separate change, and it also needs Scott's OK.
