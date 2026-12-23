import { parseTrip, tripKey, type Trip } from './itinerary'
import type { SupabaseClient } from '@supabase/supabase-js'
export type Snapshot = { revision: string; plan: Trip | null }
export type AccountTrips = {
  load: (user: string) => Promise<Snapshot | null>
  save: (user: string, previous: string | null, plan: Trip | null) => Promise<Snapshot>
}
export function accountTrips(db: SupabaseClient): AccountTrips {
  function decode(row: Record<string, unknown>, user: string): Snapshot {
    if (row.user_id !== user || typeof row.revision !== 'string' || !row.revision)
      throw Error('Invalid owner or version')
    return { revision: row.revision, plan: row.plan === null ? null : parseTrip(JSON.stringify(row.plan)) }
  }
  return {
    async load(user) {
      const { data, error } = await db
        .from('symphony_travel')
        .select('user_id,revision,plan')
        .eq('user_id', user)
        .maybeSingle()
      if (error) throw error
      return data ? decode(data, user) : null
    },
    async save(user, previous, plan) {
      const revision = crypto.randomUUID()
      const table = db.from('symphony_travel')
      const q =
        previous === null
          ? table.insert({ user_id: user, revision, plan })
          : table.update({ revision, plan }).eq('user_id', user).eq('revision', previous)
      const { data, error } = await q.select('user_id,revision,plan').single()
      if (error || !data) throw Error('Cannot confirm save')
      const saved = decode(data, user)
      if (saved.revision !== revision || JSON.stringify(saved.plan) !== JSON.stringify(plan))
        throw Error('Save mismatch')
      return saved
    },
  }
}
export const markerKey = (user: string) => tripKey(user) + ':sync'
export type Marker = { revision: string; stamp: string | null; removing?: boolean }
export function marker(user: string): Marker | null {
  const raw = localStorage.getItem(markerKey(user))
  if (!raw) return null
  const m = JSON.parse(raw)
  if (!m?.revision || typeof m.revision !== 'string' || (m.stamp !== null && typeof m.stamp !== 'string'))
    throw Error('Invalid sync marker')
  return m
}

// Browser-only copies require an explicit first upload. Never infer deletion
// from an empty cache. A changed remote revision wins only against clean data.
export function reconcile(local: Trip | null, base: Marker | null, remote: Snapshot | null) {
  if (!remote) return local ? 'offer' : 'empty'
  if (!local && !base?.removing) return remote.plan ? 'pull' : 'empty'
  if (!base) return remote.plan ? 'conflict' : 'offer'
  if (JSON.stringify(local) === JSON.stringify(remote.plan)) return 'same'
  const dirty = base.removing || base.stamp !== local?.when
  if (base.revision === remote.revision && dirty) return 'push'
  return dirty ? 'conflict' : 'pull'
}
