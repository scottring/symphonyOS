import { useEffect, useState } from 'react'
import { localYmd } from '@/lib/cadence/config'
import { repeatedRoutineHides, loadBoardMemory, rememberVisibility, visibilityFor, type BoardChoice } from '@/lib/wall/activity/boardVisibility'

// FamilyBoard is keyed by account and date. The sample day is frozen for the
// calendar, so use the actual device date for learning between preview visits.
export function useBoardVisibility(scope: string | undefined, now: Date, surface: 'kitchen' | 'today' = 'kitchen') {
  const today = localYmd(surface === 'kitchen' && scope === 'sample-kitchen' ? new Date() : now)
  const key = scope ? 'symphony.' + surface + '.visibility.v1.' + scope : null
  const [memory, setMemory] = useState(() => loadBoardMemory(key))
  const [temporary, setTemporary] = useState(false)
  const [recent, setRecent] = useState<string | null>(null)

  useEffect(() => {
    if (!recent) return
    const timer = window.setTimeout(() => setRecent(null), 18_000)
    return () => window.clearTimeout(timer)
  }, [recent])

  function choose(id: string, action: BoardChoice) {
    const next = rememberVisibility(memory, id, action, today)
    setMemory(next)
    setRecent(action === 'today' ? id : null)
    try {
      if (key) localStorage.setItem(key, JSON.stringify(next))
      setTemporary(!key)
    } catch { setTemporary(true) }
  }
  return { patternCount: (ids: (string | null)[]) => repeatedRoutineHides(memory, ids, today), stateFor: (id: string | null) => visibilityFor(memory, id, today), choose, recent, clearRecent: () => setRecent(null), temporary }
}
