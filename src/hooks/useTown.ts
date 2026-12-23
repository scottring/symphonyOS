// src/hooks/useTown.ts
//
// The town by the names this household (and this person) gave it. The row
// policies on `town_maps` decide what can be read; nothing saved, or a read
// that fails, is the town as it comes or as it last was.
import { useSyncExternalStore } from 'react'
import { supabase } from '@/lib/supabase'
import { currentTown, setTown, townMap, watchTown, type TownChoices, type TownMap } from '@/lib/town/places'

interface Row { household_id: string | null; choices: TownChoices | null }

/** `familyOnly`: a shared screen never shows one person's own names. */
export async function loadTown(familyOnly = false): Promise<void> {
  const next = await readTown(familyOnly)
  if (next) setTown(next)
}

// A screen scoped to one login can keep its own snapshot instead of
// displaying names from the previously mounted account while loading.
export async function readTown(familyOnly = false): Promise<TownMap | undefined> {
  const { data, error } = await supabase.from('town_maps').select('household_id, choices')
  if (error || !Array.isArray(data)) return
  const rows = data as unknown as Row[]
  return townMap(
    ...rows.filter((r) => r.household_id).map((r) => r.choices),
    ...(familyOnly ? [] : rows.filter((r) => !r.household_id).map((r) => r.choices)),
  )
}

export const useTown = (): TownMap => useSyncExternalStore(watchTown, currentTown)
