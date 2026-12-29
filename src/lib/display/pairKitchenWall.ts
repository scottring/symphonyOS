import { createClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

const failed = (error: string) => ({ ok: false as const, error })
const retry = 'Could not connect. Check the network and try again.'

/**
 * Upgrade an adult browser on the wall to a dedicated display. Never claim
 * as the person or sign them out to try a code. The candidate session stays
 * in memory, with no shared storage, URL handling or auth broadcasts.
 */
export async function pairKitchenWall(code: string, personId: string) {
  const value = code.trim().toUpperCase()
  if (!/^[A-Z0-9]{6}$/.test(value)) return failed('Enter all six characters.')
  const stillHere = async () => {
    const { data: { session }, error } = await supabase.auth.getSession()
    return !error && !!session && session.user.id === personId && !session.user.is_anonymous
  }
  const changed = 'The sign-in changed. Reload the wall and try again.'
  if (!await stillHere()) return failed(changed)
  const home = await supabase.rpc('get_user_household_id')
  if (home.error || typeof home.data !== 'string' || !home.data) {
    return failed('Could not verify this household. Check the connection and try again.')
  }
  const candidate = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
    auth: { storageKey: 'wall-pairing', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(15000) }) },
  })
  const { data: { session }, error } = await candidate.auth.signInAnonymously()
  if (error || !session?.user.is_anonymous) {
    return failed(error?.status === 429 ? 'Too many attempts. Wait a few minutes and try again.' : retry)
  }
  let claimed = false
  let installed = false
  try {
    const result = await candidate.rpc('claim_display_pairing', { p_code: value })
    if (result.error) {
      return failed(/not valid|expired/i.test(result.error.message)
        ? 'Code invalid or expired. Check the code or make a new one in Displays.'
        : retry)
    }
    claimed = true
    const wall = result.data
    if (wall?.household_id !== home.data || wall.family_member_id !== null || wall.layout !== null) {
      return failed('Choose The kitchen wall for this household and make a new code.')
    }
    if (!await stillHere()) return failed(changed)
    // Replace only this browser's session. Reload the app to discard
    // in-memory state from the previous account.
    const saved = await supabase.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    })
    if (saved.error || saved.data.session?.user.id !== session.user.id) return failed(retry)
    installed = true
    return { ok: true as const, familyMemberId: null }
  } finally {
    if (!installed) {
      // Undo only the candidate's new membership, never an existing tablet.
      if (claimed) await candidate.rpc('display_leave').then(() => undefined, () => undefined)
      await candidate.auth.signOut({ scope: 'local' }).catch(() => undefined)
    }
  }
}
