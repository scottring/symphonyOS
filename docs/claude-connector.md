# Claude connector (hosted Symphony MCP)

Lets claude.ai and the Claude apps read and change Symphony as the signed-in person.

- **Connector URL:** `https://mwadppyrqzuzgstmwpuy.supabase.co/functions/v1/symphony-mcp`
- **Code:** `supabase/functions/symphony-mcp/` (endpoint and sign-in handshake) and `supabase/functions/_shared/symphony-tools/register.ts` (the tools, shared with the local Claude Code server `tools/symphony-mcp-server.ts`).
- **Consent page:** `/oauth/consent` in the app.

## Add it in Claude

In claude.ai, go to Settings > Connectors > Add custom connector and paste the URL. Under OAuth client choose **Use your own OAuth client** and paste the client ID and secret of the "Claude" app (Supabase dashboard > Authentication > OAuth Apps; its redirect URI is `https://claude.ai/api/mcp/auth_callback`). Claude opens Symphony's sign-in page; sign in as yourself and tap **Allow**. Each person adds it on their own Claude account and signs in as themselves; everyone uses the same client ID and secret.

## The rule: it sees what you see

Each call runs with that person's own Supabase token, so row-level security decides what comes back. The function never uses the service role. Work and Personal items stay private to their owner; Family is shared as the household allows. Mocked tests don't prove this; check it with real accounts after any access change.

## Revoking access

Remove the connector in Claude (Settings > Connectors). Supabase also keeps a list of a person's grants (`supabase.auth.oauth` grants API) if an in-app list is ever needed.

## Production settings (Supabase dashboard)

Authentication > OAuth Server: enabled, Authorization Path `/oauth/consent`, dynamic OAuth apps **off** (it would let anyone register an app with a trusted-sounding name). The one "Claude" app is registered by hand under Authentication > OAuth Apps. The Site URL must be `https://app.symphony-os.com`. Deploy with `supabase functions deploy symphony-mcp --no-verify-jwt --use-api`.

## Dates

Edge functions run on UTC. The tools use the household's clock (`APP_TZ`, America/New_York) from `supabase/functions/_shared/schedule.ts`: date-only days are stored at Eastern midnight, times without an offset are read as Eastern, and "today" is the Eastern date.


## Where a task can be

Inbox, a day, this week's list, or Later (`someday`). There are no goals and no month, season or year lists (taken out December 2026); rows still saved under the old `month` and `quarter` buckets are read and found as Later. `place` names the room of the town a task hangs in; the rooms are in `supabase/functions/_shared/townPlaces.ts` and need the `tasks.place` column (migration `20261216150000_task_place.sql`) to be live first.

## Repeating items

Anything that repeats is a routine, not a task (Scott, 2026-12-10: weekly skating entered one task per Tuesday slipped). `supabase/functions/_shared/symphony-tools/routines.ts` gives Claude four tools:

- `symphony_create_routine`: a plain `repeat` (daily, weekdays, weekly on chosen days, monthly on a date, every N days or weeks, optional `starts_on`, `ends_on` or a count `times`), turned into the app's rule by `supabase/functions/_shared/repeatRule.ts`. Scope is derived from context and assignees, as in the app.
- `symphony_list_routines`: with `on_date`, what comes up that day and its status.
- `symphony_update_routine`: change the rule, or `ends_on` alone to stop a series.
- `symphony_mark_routine_day`: complete, skip or reset one day's occurrence; the series is untouched.

A series' last day is `recurrence_pattern.end_date` (inclusive). A count is stored as the date of its last occurrence. `src/lib/routineUtils.ts` (`withinSeries`) keeps every day outside `start_date`..`end_date` off Today, the Week and the wall; the routine editor shows it as "Ends on". `repeatRule.occursOn` mirrors the app's matcher for the shapes the connector writes (a test holds them side by side) and answers null for shapes it doesn't work out. `symphony_daily_summary` also lists today's routines.
