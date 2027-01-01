import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { localYmd } from '@/lib/cadence/config'
import { ownDayPrep, parseDayPrep, prepPath, type DayPrep } from '@/lib/today/dayPrep'

/** The prep for a day: from the signed-in person's own vault when an assistant
 *  writes one there, else their own prepared day, made the first time they
 *  open today if they asked for that (/setup/you). `settled` is when the
 *  calendar has been read, so the prep doesn't start from an old copy.
 *  Nothing when there is none or it can't be read: the day stands without it. */
export function useDayPrep(userId: string | null | undefined, day: Date, settled = true): { prep: DayPrep | null; again?: () => void; working: boolean } {
  const ymd = localYmd(day)
  const key = userId ? `${userId} ${ymd}` : ''
  const isToday = ymd === localYmd(new Date())
  const [found, setFound] = useState<{ key: string; prep: DayPrep | null; make: boolean } | null>(null)
  const [working, setWorking] = useState('')
  const tried = useRef(new Set<string>())
  const live = useRef(key)
  useEffect(() => { live.current = key }, [key])

  useEffect(() => {
    if (!userId) return
    let gone = false
    const load = async () => {
      const { data, error } = await supabase.from('notes').select('content, vault_frontmatter')
        .eq('user_id', userId).eq('source', 'vault').eq('vault_path', prepPath(ymd)).limit(1)
      if (gone || error) return
      const vault = parseDayPrep(data?.[0]?.content, data?.[0]?.vault_frontmatter as Record<string, unknown> | null, ymd)
      if (vault) { setFound({ key, prep: vault, make: false }); return }
      const [own, setup] = await Promise.all([
        supabase.from('day_preps').select('body, prepared_at').eq('user_id', userId).eq('day', ymd).maybeSingle(),
        supabase.from('personal_setup').select('prep_on').eq('user_id', userId).maybeSingle(),
      ])
      if (gone || own.error || setup.error) return
      const on = setup.data?.prep_on === true
      const prep = on ? ownDayPrep(own.data) : null
      setFound({ key, prep, make: on && !prep })
    }
    const again = () => { if (document.visibilityState === 'visible') void load() }
    void load()
    document.addEventListener('visibilitychange', again)
    return () => { gone = true; document.removeEventListener('visibilitychange', again) }
  }, [userId, ymd, key])

  const make = useCallback(async (again: boolean) => {
    setWorking(key)
    try {
      const { data, error } = await supabase.functions.invoke('symphony-agent', { body: { mode: 'day_prep', date: ymd, again } })
      const prep = error ? null : ownDayPrep(data)
      if (prep && live.current === key) setFound({ key, prep, make: false })
    } catch { /* the day stands without it */ } finally { setWorking((k) => (k === key ? '' : k)) }
  }, [key, ymd])

  const due = found?.key === key && found.make && isToday && settled
  useEffect(() => {
    if (!due || tried.current.has(key)) return
    tried.current.add(key)
    void make(false)
  }, [due, key, make])

  const prep = found?.key === key ? found.prep : null
  return { prep, working: !!key && working === key, ...(prep?.by === 'Symphony' && isToday ? { again: () => void make(true) } : {}) }
}
