// Reading and saving a kid's day (kid_days, kid_day_marks). The database
// decides who may: grown-ups in the household read and write, the kid's own
// tablet only reads its own kid. See 20261231170000_kid_days.sql.

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase as defaultSupabase } from '@/lib/supabase'
import { addDays, readBlocks, type KidDay, type KidDayDraft, type KidMark } from './kidDay'

type Row = Record<string, unknown>

function toDays(plans: Row[], marks: Row[]): KidDay[] {
  return plans.map((p) => ({
    day: String(p.day), blocks: readBlocks(p.blocks), earnsFor: String(p.earns_for), tomorrow: typeof p.tomorrow === 'string' ? p.tomorrow : '',
    marks: Object.fromEntries(marks.filter((m) => m.day === p.day).map((m) => [String(m.block_id), Number(m.minutes) as KidMark])),
  }))
}

/** The plans from the last few weeks through tomorrow, newest first. Null when
 *  they couldn't be read. */
export async function readKidDays(memberId: string, today: string, back: number, supabase = defaultSupabase): Promise<KidDay[] | null> {
  const from = addDays(today, -back), to = addDays(today, 1)
  const [plans, marks] = await Promise.all([
    supabase.from('kid_days').select('day, blocks, earns_for, tomorrow').eq('family_member_id', memberId).gte('day', from).lte('day', to).order('day', { ascending: false }),
    supabase.from('kid_day_marks').select('day, block_id, minutes').eq('family_member_id', memberId).gte('day', from).lte('day', to),
  ])
  const error = plans.error ?? marks.error
  if (error) { console.error('kid_days read failed:', error.message); return null }
  return toDays((plans.data ?? []) as Row[], (marks.data ?? []) as Row[])
}

/** Save the plan, then any hours marked with it. True when all of it went in. */
export async function saveKidDay(memberId: string, ownerId: string, day: string, draft: KidDayDraft, savedMarks: Record<string, KidMark>, supabase = defaultSupabase): Promise<boolean> {
  const plan = await supabase.from('kid_days').upsert({
    user_id: ownerId, family_member_id: memberId, day, blocks: draft.blocks, earns_for: draft.earnsFor, tomorrow: draft.tomorrow, updated_at: new Date().toISOString(),
  }, { onConflict: 'family_member_id,day' })
  if (plan.error) { console.error('kid_days save refused:', plan.error.message); return false }
  const fresh = Object.entries(draft.marks).filter(([id, m]) => savedMarks[id] !== m)
  if (fresh.length === 0) return true
  const marks = await supabase.from('kid_day_marks').upsert(fresh.map(([id, minutes]) => ({
    user_id: ownerId, family_member_id: memberId, day, block_id: id, minutes, marked_at: new Date().toISOString(),
  })), { onConflict: 'family_member_id,day,block_id' })
  if (marks.error) console.error('kid_day_marks save refused:', marks.error.message)
  return !marks.error
}

/** Mark one hour; null takes a mis-tap back. */
export async function markKidHour(memberId: string, ownerId: string, day: string, blockId: string, minutes: KidMark | null, supabase = defaultSupabase): Promise<boolean> {
  const { error } = minutes === null
    ? await supabase.from('kid_day_marks').delete().eq('family_member_id', memberId).eq('day', day).eq('block_id', blockId)
    : await supabase.from('kid_day_marks').upsert({ user_id: ownerId, family_member_id: memberId, day, block_id: blockId, minutes, marked_at: new Date().toISOString() }, { onConflict: 'family_member_id,day,block_id' })
  if (error) console.error('kid_day_marks save refused:', error.message)
  return !error
}

/** The kid's days, read again every `everyMs` and whenever the screen comes
 *  back. A failed read keeps what was there. */
export function useKidDays(memberId: string | null, today: string, back: number, everyMs: number) {
  const key = `${memberId}|${today}|${back}`
  const [state, setState] = useState<{ key: string; days: KidDay[]; failed: boolean; loaded: boolean }>({ key: '', days: [], failed: false, loaded: false })
  const turn = useRef(0)
  const refetch = useCallback(async () => {
    if (!memberId) return
    const mine = ++turn.current
    const days = await readKidDays(memberId, today, back)
    if (mine !== turn.current) return
    setState((s) => (days ? { key, days, failed: false, loaded: true } : { key, days: s.key === key ? s.days : [], failed: true, loaded: s.key === key && s.loaded }))
  }, [memberId, today, back, key])
  useEffect(() => {
    void refetch()
    const t = setInterval(() => void refetch(), everyMs)
    const seen = () => { if (document.visibilityState === 'visible') void refetch() }
    document.addEventListener('visibilitychange', seen)
    return () => { turn.current++; clearInterval(t); document.removeEventListener('visibilitychange', seen) }
  }, [refetch, everyMs])
  const fresh = state.key === key
  return { days: fresh ? state.days : [], failed: fresh && state.failed, loaded: fresh && state.loaded, refetch }
}
