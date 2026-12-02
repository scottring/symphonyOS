# Claude connector (hosted Symphony MCP)

Lets claude.ai and the Claude apps read and change Symphony as the signed-in person.

- **Connector URL:** `https://mwadppyrqzuzgstmwpuy.supabase.co/functions/v1/symphony-mcp`
- **Code:** `supabase/functions/symphony-mcp/` (endpoint and sign-in handshake) and `supabase/functions/_shared/symphony-tools/register.ts` (the tools, shared with the local Claude Code server `tools/symphony-mcp-server.ts`).
- **Consent page:** `/oauth/consent` in the app.

## Add it in Claude

In claude.ai, go to Settings > Connectors > Add custom connector and paste the URL. Claude opens Symphony's sign-in page; sign in as yourself and tap **Allow**. Each person adds it on their own Claude account and signs in as themselves.

## The rule: it sees what you see

Each call runs with that person's own Supabase token, so row-level security decides what comes back. The function never uses the service role. Work and Personal items stay private to their owner; Family is shared as the household allows. Mocked tests don't prove this; check it with real accounts after any access change.

## Revoking access

Remove the connector in Claude (Settings > Connectors). Supabase also keeps a list of a person's grants (`supabase.auth.oauth` grants API) if an in-app list is ever needed.

## Production settings (Supabase dashboard)

Authentication > OAuth Server: enabled, Authorization Path `/oauth/consent`, dynamic client registration on. The Site URL must be `https://app.symphony-os.com`. Deploy with `supabase functions deploy symphony-mcp --no-verify-jwt --use-api`.

## Dates

Edge functions run on UTC. The tools use the household's clock (`APP_TZ`, America/New_York) from `supabase/functions/_shared/schedule.ts`: date-only days are stored at Eastern midnight, times without an offset are read as Eastern, and "today" is the Eastern date.
