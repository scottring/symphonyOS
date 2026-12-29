import { useEffect, useState } from 'react'
import { kitchenDay, type KitchenDay } from '@/lib/wall/activity/kitchenDay'
import { supabase } from '@/lib/supabase'

// No local storage. A different login, date, missing permission, or failed
// refresh must never leave someone else's plan on this shared display.
export function useKitchenDay(viewer: string | undefined, date: string) {
  const [current, setCurrent] = useState<{ viewer: string; day: KitchenDay } | null>(null)
  useEffect(() => {
    if (!viewer || viewer === 'sample-kitchen') return
    let stopped = false, running = false, timer: number | undefined
    const poll = async () => {
      if (running || stopped) return
      running = true
      window.clearTimeout(timer)
      const timeout = AbortSignal.timeout(8000)
      let day: KitchenDay | null = null
      try {
        const { data, error } = await supabase.rpc('read_kitchen_day', { viewer }).abortSignal(timeout)
        if (!error) day = kitchenDay(data, date)
      } catch { /* Offline. The original household board is still usable. */ }
      running = false
      if (stopped) return
      setCurrent(day && day.items.length ? { viewer, day } : null)
      timer = window.setTimeout(poll, day ? 20000 : 60000)
    }
    void poll()
    window.addEventListener('online', poll)
    window.addEventListener('focus', poll)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      window.removeEventListener('online', poll)
      window.removeEventListener('focus', poll)
    }
  }, [viewer, date])
  return viewer && current?.viewer === viewer && current.day.date === date ? current.day : null
}
