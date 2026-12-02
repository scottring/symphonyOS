# Hosted Symphony Connector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let claude.ai and the Claude phone app read and write Symphony as the signed-in person, so Claude can be Scott's (and later Iris's) personal, work and household assistant.

**Architecture:** A new Supabase edge function, `symphony-mcp`, serves the existing 25 Symphony tools over MCP Streamable HTTP. People sign in through Supabase Auth's OAuth 2.1 server: Claude registers itself automatically, and the person approves on a new page in the app, `/oauth/consent`. Every tool call runs with that person's own access token, so database row-level security decides what they see. There is no service-role client. The tool code moves into `supabase/functions/_shared/symphony-tools/` so the hosted function and the existing local Claude Code server (`tools/symphony-mcp-server.ts`) share one copy.

**Tech Stack:** Deno edge function, `@modelcontextprotocol/sdk` 1.27 (`WebStandardStreamableHTTPServerTransport`), Hono, zod 4, supabase-js 2.86 (`auth.getClaims`, `auth.oauth.*`), React 19 page, vitest.

**Spec:** No separate spec. The decisions are in this conversation and in the Design notes below. Product background: vault `outputs/claude-assistant-project-instructions.md`.

## Design notes (decided)

- **Connector URL:** `https://mwadppyrqzuzgstmwpuy.supabase.co/functions/v1/symphony-mcp`. Use the bare function path with no `/mcp` suffix.
- **Authorization server (issuer):** `https://mwadppyrqzuzgstmwpuy.supabase.co/auth/v1`. Supabase serves its discovery document at `/.well-known/oauth-authorization-server/auth/v1`.
- **Discovery:** an unauthenticated request gets a 401 with `WWW-Authenticate: Bearer resource_metadata="<connector URL>/.well-known/oauth-protected-resource"`. The function serves that metadata itself.
- **One person per token.** Each request builds its own McpServer and supabase client from the caller's bearer token. The transport is stateless (`sessionIdGenerator: undefined`, `enableJsonResponse: true`).
- **Time zone:** the edge runtime runs on UTC, but the household runs on `America/New_York` (`APP_TZ`). Every "today", day boundary and date-only `scheduled_for` value goes through the shared app-time helpers, never through server-local `Date` methods.
- **Out of scope:** asymmetric JWT signing keys, a Settings screen for revoking access (people revoke in claude.ai), a Vercel URL alias, and switching Claude Code to the hosted URL.

## Global Constraints

- Never use a service-role key in `symphony-mcp`. Use the anon key plus the caller's token only.
- `[functions.symphony-mcp] verify_jwt = false` in `supabase/config.toml`, with a comment: discovery must answer unauthenticated requests, and the function checks the token itself.
- Deploy edge functions with `supabase functions deploy symphony-mcp --no-verify-jwt --use-api` (no Docker).
- Production steps (dashboard settings, function deploy, push to main) need Scott's go-ahead first.
- The consent page follows the paper-journal design in `src/index.css` (Crimson Pro + DM Sans). Use lucide icons, no emojis.
- Use `@/` imports in `src/`. Imports inside `supabase/functions/` are relative and end in `.ts`.
- `npm test` is watch mode. Use `npx vitest run <path>`.
- Type-check with `npx tsc --noEmit -p tsconfig.app.json` (the root tsconfig checks nothing).

## Review Focus

1. **Evening use:** a brief asked for at 9pm ET must show today, not tomorrow (UTC has already rolled over). This is pinned in Task 1 and Task 2.
2. **Signing in on the consent page:** a person who is signed out signs in and must land back on `/oauth/consent?authorization_id=…`, not on Today. Task 4 has a test for this, plus a check in the live walk.
3. **A second account sees only its own data and Family:** checked with real accounts in Task 5, because mocked tests can't prove database privacy.
4. **Expired or garbage token:** must get a 401 with the discovery header, not a 500 or an empty tool list, so Claude knows to refresh the token. Pinned in Task 3.
5. **Claude asks for the `openid` scope:** with HS256 signing keys, Supabase can't issue ID tokens, so sign-in would fail. Task 5 checks the requested scope. If `openid` is requested, stop and bring Scott the signing-key decision.

---

### Task 1: App-time helpers shared by the edge functions

**Files:**
- Create: `supabase/functions/_shared/appTime.ts`
- Create: `supabase/functions/_shared/appTime.test.ts`
- Modify: `supabase/functions/symphony-agent/schedule.ts` (move `APP_TZ` and `etOffsetMinutes` out of this file and re-export them from `../_shared/appTime.ts`)

**Interfaces:**
- Produces: `APP_TZ = 'America/New_York'`; `etOffsetMinutes(dateStr: string): number` (moved unchanged); `appToday(now?: Date): string` (YYYY-MM-DD in APP_TZ); `appDayBounds(day: string): { start: string; end: string }` (UTC ISO strings for local 00:00:00.000 and 23:59:59.999); `toAppMidnight<T>(value: T): T | string` (a date-only string becomes the UTC ISO of local midnight; anything else passes through, like `src/lib/scheduledFor.ts` does today).

- [ ] **Step 1: Write the failing tests** in `appTime.test.ts`:
  - `appToday(new Date('2026-12-03T02:30:00Z'))` → `'2026-12-02'` (9:30pm ET)
  - `appToday(new Date('2026-07-01T03:59:00Z'))` → `'2026-06-30'`
  - `toAppMidnight('2026-12-10')` → `'2026-12-10T05:00:00.000Z'`; `toAppMidnight('2026-07-01')` → `'2026-07-01T04:00:00.000Z'`; `toAppMidnight('2026-03-08')` → `'2026-03-08T05:00:00.000Z'` (the DST change happens at 2am, so midnight is still EST)
  - `toAppMidnight('2026-12-10T15:00:00Z')`, `toAppMidnight('')` and `toAppMidnight(undefined)` return the input unchanged
  - `appDayBounds('2026-12-02')` → `{ start: '2026-12-02T05:00:00.000Z', end: '2026-12-03T04:59:59.999Z' }`
  - The existing `symphony-agent` schedule tests still pass.
- [ ] **Step 2:** `npx vitest run supabase/functions/_shared/appTime.test.ts`: expect FAIL (module missing).
- [ ] **Step 3:** Implement using `Intl.DateTimeFormat('en-CA', { timeZone: APP_TZ })` for `appToday`, and `etOffsetMinutes` for the midnight math.
- [ ] **Step 4:** `npx vitest run supabase/functions/_shared/appTime.test.ts supabase/functions/symphony-agent/`: expect PASS.
- [ ] **Step 5:** Commit `feat(connector): app-time helpers shared by edge functions`.

### Task 2: Move the Symphony tools into a shared module

**Files:**
- Create: `supabase/functions/_shared/symphony-tools/register.ts` (every `server.tool(...)` call and helper from `tools/symphony-mcp-server.ts`, moved)
- Create: `supabase/functions/_shared/symphony-tools/register.test.ts`
- Modify: `tools/symphony-mcp-server.ts` (shrinks to sign-in, `registerSymphonyTools`, and the stdio transport)

**Interfaces:**
- Consumes: Task 1 `appToday`, `appDayBounds`, `toAppMidnight`.
- Produces: `registerSymphonyTools(server: McpServer, ctx: ToolContext): void` and `type ToolContext = { db: SupabaseClient; userId: string; now?: () => Date }`. Also `SYMPHONY_TOOL_NAMES: readonly string[]` (the 25 current names, in registration order).

Move the code without changing behavior, with three exceptions. Module globals `supabase` and `userId` become `ctx.db` and `ctx.userId`. `normalizeScheduledFor` becomes `toAppMidnight`. Every server-local date read becomes an app-time call: line 595 (`toISOString().split('T')[0]` plus `T00:00:00` strings) becomes `appToday(now())` plus `appDayBounds`, and lines 415 and 1078 (`toLocaleDateString('en-CA')`) become `appToday(now())`. Bare package imports (`zod`, `@modelcontextprotocol/sdk/server/mcp.js`, `@supabase/supabase-js`) stay bare. Node resolves them from node_modules, and Deno resolves them through Task 3's `deno.json`.

- [ ] **Step 1: Write the failing tests.** Connect a real `McpServer` to an SDK `Client` through `InMemoryTransport.createLinkedPair()`, with a recording fake `db` (follow the `fakeDb` pattern in `supabase/functions/symphony-agent/meals.test.ts`).
  - `lists every tool`: `listTools()` names equal `SYMPHONY_TOOL_NAMES`, and that list has 25 entries.
  - `create_task stores a date-only day at ET midnight`: calling `symphony_create_task` with `{ title: 'x', scheduled_for: '2026-12-10' }` inserts `scheduled_for: '2026-12-10T05:00:00.000Z'`, `bucket: 'timed'` and `user_id: ctx.userId`.
  - `daily summary uses the household's today in the evening`: with `now = () => new Date('2026-12-03T02:30:00Z')`, the `tasks` query for today uses the range `2026-12-02T05:00:00.000Z`…`2026-12-03T04:59:59.999Z`.
- [ ] **Step 2:** `npx vitest run supabase/functions/_shared/symphony-tools/`: expect FAIL.
- [ ] **Step 3:** Move the code into `register.ts` as described above, then shrink `tools/symphony-mcp-server.ts` to call `registerSymphonyTools(server, { db: supabase, userId })`.
- [ ] **Step 4:** `npx vitest run supabase/functions/_shared/symphony-tools/` passes. `npx tsc --noEmit -p tsconfig.app.json` is clean. The live check `npx tsx tools/test-mcp-tools.ts` (needs the SUPABASE_* env from Scott's local MCP config) still passes, including its reversible meal round-trip.
- [ ] **Step 5:** Commit `refactor(connector): Symphony tools in one shared module`.

### Task 3: The `symphony-mcp` edge function

**Files:**
- Create: `supabase/functions/symphony-mcp/index.ts`
- Create: `supabase/functions/symphony-mcp/auth.ts`
- Create: `supabase/functions/symphony-mcp/auth.test.ts`
- Create: `supabase/functions/symphony-mcp/deno.json` (imports: `zod` → `npm:zod@^4.3.6`, `@modelcontextprotocol/sdk/` → `npm:/@modelcontextprotocol/sdk@1.27.1/`, `@supabase/supabase-js` → `npm:@supabase/supabase-js@2.86.0`, `hono` → `npm:hono@^4.9.7`)
- Modify: `supabase/config.toml` (add `[functions.symphony-mcp]` with `verify_jwt = false` and its comment, plus `[auth.oauth_server] enabled = true`, `authorization_url_path = "/oauth/consent"`, `allow_dynamic_registration = false` for local parity)

**Interfaces:**
- Consumes: Task 2 `registerSymphonyTools`.
- Produces (auth.ts, pure functions): `bearerToken(req: Request): string | null`; `unauthorized(resourceMetadataUrl: string): Response`; `protectedResourceMetadata(resource: string, issuer: string): { resource: string; authorization_servers: string[]; bearer_methods_supported: ['header']; resource_name: 'Symphony' }`; `CORS_HEADERS` (allow origin `*`, allow headers `authorization, content-type, mcp-protocol-version`, expose `WWW-Authenticate`).

`index.ts` uses Hono with `basePath('/symphony-mcp')`. `GET /.well-known/oauth-protected-resource` returns the metadata. `OPTIONS *` returns 204 with the CORS headers. `ALL /` works like this: no token → `unauthorized`. Otherwise build `createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: 'Bearer ' + token } }, auth: { persistSession: false } })` and call `auth.getClaims(token)`. An error or a missing `sub` → `unauthorized`. Otherwise create a new McpServer, call `registerSymphonyTools(server, { db, userId: claims.sub })`, and pass the request to a stateless `WebStandardStreamableHTTPServerTransport`. RESOURCE = `${SUPABASE_URL}/functions/v1/symphony-mcp`, ISSUER = `${SUPABASE_URL}/auth/v1`.

- [ ] **Step 1: Write the failing tests** in `auth.test.ts`:
  - `bearerToken`: `'Bearer abc'` → `'abc'`; `'bearer abc'` → `'abc'`; `'Basic abc'` → `null`; no header → `null`; `'Bearer '` → `null`.
  - `unauthorized('https://x/.well-known/oauth-protected-resource')` has status 401 and `WWW-Authenticate` exactly `Bearer resource_metadata="https://x/.well-known/oauth-protected-resource"`, and its `Access-Control-Expose-Headers` includes `WWW-Authenticate`.
  - `protectedResourceMetadata('https://r', 'https://i/auth/v1')` deep-equals `{ resource: 'https://r', authorization_servers: ['https://i/auth/v1'], bearer_methods_supported: ['header'], resource_name: 'Symphony' }`.
- [ ] **Step 2:** `npx vitest run supabase/functions/symphony-mcp/`: expect FAIL.
- [ ] **Step 3:** Implement `auth.ts` and `index.ts` as described above.
- [ ] **Step 4:** `npx vitest run supabase/functions/symphony-mcp/` passes. `deno check supabase/functions/symphony-mcp/index.ts` is clean (if Deno isn't installed, the deploy in Task 5 is the type check).
- [ ] **Step 5:** Commit `feat(connector): symphony-mcp edge function with OAuth discovery`.

### Task 4: The consent page at `/oauth/consent`

**Files:**
- Create: `src/pages/OAuthConsentPage.tsx`
- Create: `src/pages/OAuthConsentPage.test.tsx`
- Modify: `src/main.tsx` (add `<Route path="/oauth/consent" element={<AuthGate>{() => <OAuthConsentPage />}</AuthGate>} />` beside the other top-level routes, wrapped in AuthGate only, not EditionGate or FirstRunGate)

**Interfaces:**
- Consumes: `supabase.auth.oauth.getAuthorizationDetails(id)`, `approveAuthorization(id, { skipBrowserRedirect: true })`, `denyAuthorization(id, { skipBrowserRedirect: true })`. Each approve or deny result carries `data.redirect_url`.
- Produces: `export function OAuthConsentPage(): JSX.Element`.

Fixed copy:
- Heading: `{client name} wants to use Symphony as you`
- Body: `It can read and change what you can see in Symphony: tasks, lists, meals, notes, contacts and choices. It signs in as {email}, so your Work and Personal items stay yours.`
- Buttons: `Allow` / `Not now`
- No `authorization_id`: `This link is incomplete. Start again from Claude.`
- Lookup failed: `This request has expired. Start again from Claude.`

- [ ] **Step 1: Write the failing tests.** Mock `@/lib/supabase`'s `auth.oauth` and `window.location.assign`.
  - With no `authorization_id`, the incomplete-link message shows and no OAuth call is made.
  - With details `{ client: { name: 'Claude' }, user: { email: 'a@b.c' } }`, the heading reads `Claude wants to use Symphony as you`.
  - Clicking Allow calls `approveAuthorization('abc', { skipBrowserRedirect: true })` and then `location.assign(redirect_url)`.
  - Clicking Not now calls `denyAuthorization` and then assigns its `redirect_url`.
  - When details already include `redirect_uri` (consent given earlier), the page assigns it right away without showing buttons.
  - Route test: rendering `/oauth/consent?authorization_id=abc` signed out shows the sign-in form. After sign-in, the path and query are unchanged (Review Focus 2).
- [ ] **Step 2:** `npx vitest run src/pages/OAuthConsentPage.test.tsx`: expect FAIL.
- [ ] **Step 3:** Implement the page and the route.
- [ ] **Step 4:** Tests pass. Run the type check and `npm run lint`. Check the page in the browser at desktop width and at 375px.
- [ ] **Step 5:** Commit `feat(connector): consent page for Claude sign-in`.

### Task 5: Turn it on and prove it (needs Scott's go-ahead for each production step)

**Files:**
- Modify: `docs/` (add a short `docs/claude-connector.md`: connector URL, how to add it in claude.ai, how to revoke, the "sees what you see" rule)

- [ ] **Step 1 (Scott OK):** In the Supabase dashboard, open Authentication > OAuth Server. Enable it, set Authorization Path to `/oauth/consent`, and leave dynamic registration off (decided 2026-12-02: Supabase warns it lets anyone register a lookalike app). Register one "Claude" app by hand under OAuth Apps with redirect `https://claude.ai/api/mcp/auth_callback`. Confirm the Site URL is `https://app.symphony-os.com`. Check: `curl -s -o /dev/null -w '%{http_code}' https://mwadppyrqzuzgstmwpuy.supabase.co/.well-known/oauth-authorization-server/auth/v1` → `200`.
- [ ] **Step 2 (Scott OK):** Rebase on origin/main, run `npm run build`, open a PR, and merge to main after Scott approves. Confirm the consent page loads at app.symphony-os.com. Then run `supabase functions deploy symphony-mcp --no-verify-jwt --use-api`.
- [ ] **Step 3:** Smoke checks. An unauthenticated `POST` to the connector URL → 401 with the `WWW-Authenticate` header. `GET …/symphony-mcp/.well-known/oauth-protected-resource` → the metadata JSON. A garbage `Bearer x` → 401 (Review Focus 4).
- [ ] **Step 4:** In MCP Inspector (`npx -y @modelcontextprotocol/inspector`), connect to the connector URL. The OAuth flow should reach the consent page, sign in as the test account, and list 25 tools. Note the requested scope. If it includes `openid`, stop and bring Scott the signing-key decision (Review Focus 5).
- [ ] **Step 5: Privacy with real accounts.** Connect as the test account and call `symphony_list_tasks` and `symphony_daily_summary`. Then check with an RLS rollback query (the memory "two-account RLS test" pattern) that none of Scott's Work or Personal task ids come back, while Family items assigned to the test account's household do. Record the counts.
- [ ] **Step 6 (Scott does this; about 2 minutes):** In claude.ai, go to Settings > Connectors > Add custom connector, paste the connector URL, sign in as himself, and Allow. Ask "what's on today?" and "add a Work task: send Sappi the attachments, Friday". Confirm the task shows in Symphony on Friday, in Work.
- [ ] **Step 7:** Commit the docs and update the vault's `context/symphony-os.md` with what shipped.
