// Which routines the family still does (learned.ts): the last four weeks of
// check-offs. Access rules limit it to their own household's.

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { localYmd } from '@/lib/cadence/config'
import { onInstancesChanged } from '@/lib/instancesChangedSignal'
import { countUse, USE_DAYS, type RoutineUse } from '@/lib/today/learned'

const PAGE = 1000, PAGES = 6

async function readUse(): Promise<RoutineUse> {
  const since = new Date()
  since.setDate(since.getDate() - USE_DAYS)
  const rows: { entity_id: string; date: string; status: string }[] = []
  for (let n = 0; n < PAGES; n++) {
    const { data, error } = await supabase.from('actionable_instances').select('entity_id, date, status')
      .eq('entity_type', 'routine').eq('status', 'completed').gte('date', localYmd(since)).lte('date', localYmd(new Date()))
      .order('date', { ascending: false }).order('id').range(n * PAGE, (n + 1) * PAGE - 1)
    if (error) return 'unknown'
    rows.push(...(data ?? []))
    if ((data ?? []).length < PAGE) break
  }
  return countUse(rows)
}

export function useRoutineUse(on: boolean): RoutineUse {
  const [use, setUse] = useState<RoutineUse>(null)
  useEffect(() => {
    if (!on) return
    let gone = false
    const read = () => void readUse().catch((): RoutineUse => 'unknown').then((u) => { if (!gone) setUse(u) })
    read()
    const stop = onInstancesChanged(read)
    return () => { gone = true; stop() }
  }, [on])
  return use
}
