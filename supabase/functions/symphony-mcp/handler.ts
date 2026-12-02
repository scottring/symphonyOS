// The connector's request handling, apart from Deno.serve so it can be tested.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { registerSymphonyTools } from '../_shared/symphony-tools/register.ts'
import { bearerToken, CORS_HEADERS, protectedResourceMetadata, unauthorized } from './auth.ts'

const METADATA_PATH = '/.well-known/oauth-protected-resource'

export type HandlerDeps = {
  supabaseUrl: string
  /** A client that sends `token` on every request (so RLS sees that person). */
  clientFor: (token: string) => SupabaseClient
}

export function makeHandler({ supabaseUrl, clientFor }: HandlerDeps): (req: Request) => Promise<Response> {
  const resource = `${supabaseUrl}/functions/v1/symphony-mcp`
  const issuer = `${supabaseUrl}/auth/v1`

  return async (req) => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS })

    if (new URL(req.url).pathname.endsWith(METADATA_PATH)) {
      return Response.json(protectedResourceMetadata(resource, issuer), { headers: CORS_HEADERS })
    }

    const token = bearerToken(req)
    if (!token) return unauthorized(resource + METADATA_PATH)

    const db = clientFor(token)
    // getClaims THROWS for an expired or malformed token (it returns only
    // AuthErrors). Tokens expire hourly; a 401 with the header is what makes
    // Claude refresh, where a 500 would just break the connector.
    let userId: string | undefined
    try {
      const { data, error } = await db.auth.getClaims(token)
      userId = error ? undefined : data?.claims?.sub
    } catch {
      userId = undefined
    }
    if (!userId) return unauthorized(resource + METADATA_PATH)

    const server = new McpServer({ name: 'symphony', version: '1.0.0' })
    registerSymphonyTools(server, { db, userId })
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    await server.connect(transport)
    const res = await transport.handleRequest(req)
    const headers = new Headers(res.headers)
    for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v)
    return new Response(res.body, { status: res.status, headers })
  }
}
