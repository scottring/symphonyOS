import { useState } from 'react'

// A board disposition belongs to one assignment and one occurrence. Keep it
// out of display preferences. Only currently authorized rows can be reopened.
export function useMissedOnBoard(scope?: string) {
  const key = scope && 'symphony.kitchen.missed.v1.' + scope
  const [temporary, setTemporary] = useState(!key)
  const [entries, setEntries] = useState<string[]>(() => {
    try {
      const ids: unknown = key && JSON.parse(localStorage.getItem(key) || '[]')
      return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string').slice(-250) : []
    } catch { return [] }
  })
  function record(id: string, missed: boolean) {
    const other = entries.filter(entry => entry !== id)
    const next = missed ? [...other, id].slice(-250) : other
    setEntries(next)
    if (key) {
      try { localStorage.setItem(key, JSON.stringify(next)); setTemporary(false) }
      catch { setTemporary(true) }
    }
  }
  return { entries, record, temporary }
}
