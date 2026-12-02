// The connector's half of MCP sign-in. Claude calls with no token, gets a 401
// naming the resource metadata, reads which authorization server to use
// (Supabase Auth's OAuth 2.1 server), signs the person in there, and calls
// again with their access token. No imports, so vitest can test it.

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
}

export function bearerToken(req: Request): string | null {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get('authorization') ?? '')
  return m ? m[1] : null
}

export function unauthorized(resourceMetadataUrl: string): Response {
  return new Response(JSON.stringify({ error: 'unauthorized', error_description: 'Sign in to Symphony to use this connector.' }), {
    status: 401,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
      'WWW-Authenticate': `Bearer resource_metadata="${resourceMetadataUrl}"`,
    },
  })
}

export function protectedResourceMetadata(resource: string, issuer: string) {
  return {
    resource,
    authorization_servers: [issuer],
    bearer_methods_supported: ['header'] as ['header'],
    resource_name: 'Symphony' as const,
  }
}
