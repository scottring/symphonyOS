// Dry or wet, night by night (Scott, 2026-12-11): one row per kid per
// morning in kid_nights, the day they woke up and what they marked. Read by
// the household's grown-ups and the kid's own tablet only (RLS); written only
// through set_kid_night, which lets a tablet mark its own kid and nobody else.
// See supabase/migrations/20261211120000_kid_nights.sql.

import { useCallback, useEffect, useState } from 'react'
import { supabase as defaultSupabase } from '@/lib/supabase'
import type { NightMark } from './kidPanelModel'

/** 'YYYY-MM-DD' for the local day. */
export function localYmd(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** What the kid marked on the morning of `wokeOn`, or null. */
export async function readKidNight(memberId: string, wokeOn: string, supabase = defaultSupabase): Promise<NightMark | null> {
  const { data, error } = await supabase
    .from('kid_nights')
    .select('mark')
    .eq('family_member_id', memberId)
    .eq('woke_on', wokeOn)
    .maybeSingle()
  if (error) { console.error('kid_nights read failed:', error.message); return null }
  const mark = (data as { mark?: string } | null)?.mark
  return mark === 'dry' || mark === 'wet' ? mark : null
}

/** Mark the morning dry or wet; null takes the answer back. */
export async function setKidNight(memberId: string, wokeOn: string, mark: NightMark | null, supabase = defaultSupabase): Promise<boolean> {
  const { error } = await supabase.rpc('set_kid_night', { p_member_id: memberId, p_woke_on: wokeOn, p_mark: mark })
  if (error) console.error('set_kid_night refused:', error.message)
  return !error
}

/** This morning's answer for a kid, and a way to change it. The answer shows
 *  at once and is read again from the server after each write and each day. */
export function useKidNight(memberId: string, today: string): { mark: NightMark | null; set: (mark: NightMark | null) => Promise<void> } {
  const [state, setState] = useState<{ key: string; mark: NightMark | null }>({ key: '', mark: null })
  const key = `${memberId}|${today}`
  useEffect(() => {
    let live = true
    void readKidNight(memberId, today).then((mark) => { if (live) setState({ key, mark }) })
    return () => { live = false }
  }, [memberId, today, key])
  const set = useCallback(async (mark: NightMark | null) => {
    setState({ key, mark })
    const ok = await setKidNight(memberId, today, mark)
    const saved = await readKidNight(memberId, today)
    if (!ok || saved !== mark) setState({ key, mark: saved })
  }, [memberId, today, key])
  return { mark: state.key === key ? state.mark : null, set }
}
