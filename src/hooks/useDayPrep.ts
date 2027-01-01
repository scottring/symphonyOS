import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { localYmd } from '@/lib/cadence/config'
import { parseDayPrep, prepPath, type DayPrep } from '@/lib/today/dayPrep'

/** The prep for a day, from the signed-in person's own vault. Nothing when
 *  there is none or it can't be read: the day stands without it. */
export function useDayPrep(userId: string | null | undefined, day: Date): DayPrep | null {
  const ymd = localYmd(day)
  const key = userId ? `${userId} ${ymd}` : ''
  const [found, setFound] = useState<{ key: string; prep: DayPrep | null } | null>(null)
  useEffect(() => {
    if (!userId) return
    let gone = false
    const load = async () => {
      const { data, error } = await supabase.from('notes').select('content, vault_frontmatter')
        .eq('user_id', userId).eq('source', 'vault').eq('vault_path', prepPath(ymd)).limit(1)
      if (!gone && !error) setFound({ key, prep: parseDayPrep(data?.[0]?.content, data?.[0]?.vault_frontmatter as Record<string, unknown> | null, ymd) })
    }
    const again = () => { if (document.visibilityState === 'visible') void load() }
    void load()
    document.addEventListener('visibilitychange', again)
    return () => { gone = true; document.removeEventListener('visibilitychange', again) }
  }, [userId, ymd, key])
  return found?.key === key ? found.prep : null
}
