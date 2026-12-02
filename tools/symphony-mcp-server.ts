#!/usr/bin/env npx tsx
/**
 * Symphony OS MCP Server (local, stdio)
 *
 * Exposes Symphony as MCP tools for Claude Code on this Mac, signed in as one
 * person. The tools themselves live in
 * supabase/functions/_shared/symphony-tools/register.ts, shared with the
 * hosted connector (supabase/functions/symphony-mcp) that claude.ai uses.
 *
 * Usage:
 *   npx tsx tools/symphony-mcp-server.ts
 *
 * Env vars required:
 *   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_USER_EMAIL, SUPABASE_USER_PASSWORD
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createClient } from '@supabase/supabase-js'
import { registerSymphonyTools } from '../supabase/functions/_shared/symphony-tools/register.ts'

const SUPABASE_URL = process.env.SUPABASE_URL!
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY!
const SUPABASE_USER_EMAIL = process.env.SUPABASE_USER_EMAIL!
const SUPABASE_USER_PASSWORD = process.env.SUPABASE_USER_PASSWORD!

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_USER_EMAIL || !SUPABASE_USER_PASSWORD) {
  console.error('Missing required env vars: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_USER_EMAIL, SUPABASE_USER_PASSWORD')
  process.exit(1)
}

async function main() {
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  const { data, error } = await supabase.auth.signInWithPassword({
    email: SUPABASE_USER_EMAIL,
    password: SUPABASE_USER_PASSWORD,
  })
  if (error) {
    console.error('Supabase auth failed:', error.message)
    process.exit(1)
  }
  const server = new McpServer({ name: 'symphony', version: '1.0.0' })
  registerSymphonyTools(server, { db: supabase, userId: data.user.id })
  await server.connect(new StdioServerTransport())
}

main().catch((err) => {
  console.error('Failed to start Symphony MCP server:', err)
  process.exit(1)
})
