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

Authentication > OAuth Server: enabled, Authorization Path `/oauth/consent`, dynamic OAuth apps **off** (it would let anyone register an app with a trusted-sounding name). The one "Claude" app is registered by hand under Authentication > OAuth Apps: confidential, token auth method **Request body (`client_secret_post`)** — claude.ai sends the secret in the body, and the default header method fails with "client is registered for 'client_secret_basic'".

The project signs tokens with an ES256 key (Settings > JWT Keys, rotated 2026-12-02): Claude asks for `openid`, and Supabase refuses to sign ID tokens with the legacy HS256 secret. The legacy secret stays under *Previously used* and must not be revoked while the legacy `anon` and `service_role` keys are in use. The Site URL must be `https://app.symphony-os.com`. Deploy with `supabase functions deploy symphony-mcp --no-verify-jwt --use-api`.

## Dates

Edge functions run on UTC. The tools use the household's clock (`APP_TZ`, America/New_York) from `supabase/functions/_shared/schedule.ts`: date-only days are stored at Eastern midnight, times without an offset are read as Eastern, and "today" is the Eastern date.
