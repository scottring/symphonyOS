// Keeps what this person hid from their timeline, on every device they use.
// This browser remembers it too, so the page opens right and a failed read
// never brings back what they hid.

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { sameHidden, type Hidden } from '@/lib/today/timelineHidden'

const KEY = 'symphony-timeline-hidden'
const read = (user: string): Hidden[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(`${KEY}:${user}`) ?? '[]')
    return Array.isArray(v) ? v.filter((h): h is Hidden => !!h && typeof h.item === 'string' && (h.day === null || typeof h.day === 'string')) : []
  } catch { return [] }
}
const write = (user: string, all: Hidden[]) => { try { localStorage.setItem(`${KEY}:${user}`, JSON.stringify(all)) } catch { /* private window */ } }

export function useTimelineHidden(userId: string | null | undefined, ymd: string, on: boolean) {
  const [state, setState] = useState<{ user: string; all: Hidden[] }>(() => ({ user: userId ?? '', all: userId ? read(userId) : [] }))
  const all = state.user === (userId ?? '') ? state.all : []
  const now = useRef(all)
  useEffect(() => { now.current = all })
  // A read that began before a tap would undo the tap.
  const taps = useRef(0)
  const put = useCallback((next: Hidden[]) => { if (!userId) return; now.current = next; setState({ user: userId, all: next }); write(userId, next) }, [userId])

  useEffect(() => {
    if (!userId || !on) return
    let gone = false
    const load = async () => {
      const at = taps.current
      const { data, error } = await supabase.from('timeline_hidden').select('item, day').eq('user_id', userId).or(`day.is.null,day.eq.${ymd}`)
      if (gone || error || !data || at !== taps.current) return
      const fresh = data as Hidden[]
      put([...now.current.filter((h) => h.day !== null && h.day !== ymd), ...fresh])
    }
    void load()
    const seen = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', seen)
    return () => { gone = true; document.removeEventListener('visibilitychange', seen) }
  }, [userId, ymd, on, put])

  /** True when it is kept for every device; here it holds either way. */
  const setHidden = useCallback(async (things: readonly Hidden[], hide: boolean): Promise<boolean> => {
    if (!userId || !things.length) return false
    taps.current++
    const rest = now.current.filter((h) => !things.some((t) => sameHidden(t, h)))
    put(hide ? [...rest, ...things] : rest)
    const went = await Promise.all(things.map(async (t) => {
      const table = supabase.from('timeline_hidden')
      if (hide) { const { error } = await table.insert({ user_id: userId, item: t.item, day: t.day }); return !error || error.code === '23505' }
      const gone = table.delete().eq('user_id', userId).eq('item', t.item)
      const { error } = await (t.day === null ? gone.is('day', null) : gone.eq('day', t.day))
      return !error
    }))
    taps.current++
    return went.every(Boolean)
  }, [userId, put])
  return { hidden: all, setHidden }
}
