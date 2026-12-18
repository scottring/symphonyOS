// src/hooks/useHouseNotes.ts
//
// The family's open things, for the kitchen wall: the town hangs the ones with
// a place, and the Overview lists what's late or coming up. Family context only, like everything else on the wall; the
// row policies decide the rest. Null until it has loaded, and it stays null
// where it can't (the wall then simply has no house).

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { parseLocalYmd } from '@/lib/cadence/config'
import { loadTown } from './useTown'
import type { TownTask } from '@/lib/town/townNotes'

interface Row {
  id: string; title: string; place: string | null; scheduled_for: string | null; bucket: string | null; week_start: string | null; due_on: string | null; ends_on?: string | null
  assigned_to: string | null; assigned_to_all: string[] | null; created_at: string
}

export const houseTask = (r: Row): TownTask => ({
  id: r.id, title: r.title, place: r.place, scheduledFor: r.scheduled_for ? new Date(r.scheduled_for) : null, bucket: r.bucket, weekStart: r.week_start, dueOn: r.due_on ? parseLocalYmd(r.due_on) : null, endsOn: r.ends_on ? parseLocalYmd(r.ends_on) : null,
  assignedTo: r.assigned_to, assignedToAll: r.assigned_to_all, createdAt: new Date(r.created_at),
})

/** `refreshKey` changes whenever the wall has re-read its day. */
export function useHouseNotes(refreshKey: unknown) {
  const [tasks, setTasks] = useState<TownTask[] | null>(null)
  const refresh = useCallback(async () => {
    await loadTown(true).catch(() => {}) // the names first, so the notes land in the right rooms
    const { data, error } = await supabase
      .from('tasks')
      .select('id, title, place, scheduled_for, bucket, week_start, due_on, ends_on, assigned_to, assigned_to_all, created_at')
      .eq('context', 'family')
      .eq('completed', false)
      .is('dismissed_at', null)
      .is('parent_task_id', null)
      .or('category.is.null,category.neq.paper')
    if (error) { console.error('the house did not load:', error.message); return }
    setTasks(((data ?? []) as unknown as Row[]).map(houseTask))
  }, [])
  useEffect(() => { void refresh() }, [refresh, refreshKey])
  return { tasks, refresh }
}
