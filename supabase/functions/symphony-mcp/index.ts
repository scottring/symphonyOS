// Symphony's hosted MCP connector, for claude.ai and the Claude apps.
//
// Claude signs each person in through Supabase Auth's OAuth 2.1 server and
// calls here with that person's access token. Every query runs with that
// token, so row-level security decides what they see: no service role, ever.
// Stateless: each request builds its own server, client and transport
// (handler.ts).
//
// verify_jwt is off in config.toml because discovery must answer callers who
// have no token yet; the handler checks the token itself.
import { createClient } from '@supabase/supabase-js'
import { makeHandler } from './handler.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!

Deno.serve(makeHandler({
  supabaseUrl: SUPABASE_URL,
  clientFor: (token) => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  }),
}))
