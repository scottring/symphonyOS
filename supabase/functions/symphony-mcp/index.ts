// Symphony's hosted MCP connector, for claude.ai and the Claude apps.
//
// Claude signs each person in through Supabase Auth's OAuth 2.1 server and
// calls here with that person's access token. Every query runs with that
// token, so row-level security decides what they see: no service role, ever.
// Stateless: each request builds its own server, client and transport.
//
// verify_jwt is off in config.toml because discovery must answer callers who
// have no token yet; this function checks the token itself.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { createClient } from '@supabase/supabase-js'
import { registerSymphonyTools } from '../_shared/symphony-tools/register.ts'
import { bearerToken, CORS_HEADERS, protectedResourceMetadata, unauthorized } from './auth.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const RESOURCE = `${SUPABASE_URL}/functions/v1/symphony-mcp`
const ISSUER = `${SUPABASE_URL}/auth/v1`
const METADATA_PATH = '/.well-known/oauth-protected-resource'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS })

  if (new URL(req.url).pathname.endsWith(METADATA_PATH)) {
    return Response.json(protectedResourceMetadata(RESOURCE, ISSUER), { headers: CORS_HEADERS })
  }

  const token = bearerToken(req)
  if (!token) return unauthorized(RESOURCE + METADATA_PATH)

  const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await db.auth.getClaims(token)
  const userId = data?.claims?.sub
  if (error || !userId) return unauthorized(RESOURCE + METADATA_PATH)

  const server = new McpServer({ name: 'symphony', version: '1.0.0' })
  registerSymphonyTools(server, { db, userId })
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await server.connect(transport)
  const res = await transport.handleRequest(req)
  const headers = new Headers(res.headers)
  for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v)
  return new Response(res.body, { status: res.status, headers })
})
