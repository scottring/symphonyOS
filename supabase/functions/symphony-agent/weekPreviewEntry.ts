// Build this entry separately with esbuild, format=esm, platform=neutral,
// external:https://*, and define WEEK_PREVIEW_ORIGIN as the exact preview URL origin.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.86.0'
import { weekPreview } from './weekPreview.ts'

declare const WEEK_PREVIEW_ORIGIN: string
Deno.serve((req) => weekPreview(req, {
  origin: WEEK_PREVIEW_ORIGIN,
  key: Deno.env.get('ANTHROPIC_API_KEY') ?? '',
  model: Deno.env.get('SYMPHONY_AGENT_MODEL') ?? '',
  client: (authorization) => createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    },
  ),
}))
