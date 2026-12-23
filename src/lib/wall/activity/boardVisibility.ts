// Display choices are made only on a list the wall is already allowed to show.
// A future assistant can consume the same decision without access to task text.
export type BoardChoice = 'today' | 'keep' | 'restore'
export type BoardMemory = Record<string, { day: string; repeat: boolean; keep: boolean }>

export function boardIdentity(kind: 'home' | 'school', ids: string[], owners: string[]) {
  // Never suppress by title. A new assignment or a changed group gets a fresh start.
  return ids.length ? JSON.stringify([kind, [...new Set(ids)].sort(), [...new Set(owners)].sort()]) : null
}

export function visibilityFor(memory: BoardMemory, id: string | null, today: string) {
  const choice = id ? memory[id] : undefined
  if (choice?.keep) return 'kept'
  if (choice?.day === today) return choice.repeat ? 'suggest' : 'today'
  return 'visible'
}

export function rememberVisibility(memory: BoardMemory, id: string, action: BoardChoice, today: string): BoardMemory {
  // Forget stale observations on the next interaction. Explicit choices last.
  const cutoff = Date.parse(today) - 30 * 86_400_000
  const next = Object.fromEntries(Object.entries(memory).filter(([, entry]) =>
    entry.keep || (entry.day <= today && Date.parse(entry.day) >= cutoff),
  ))
  if (action === 'restore') {
    delete next[id]
    return next
  }
  const before = next[id]
  // One signal per local day. Repetition can suggest, never silently decide.
  const repeat = !!before && (before.repeat || before.day !== today)
  next[id] = { day: today, repeat, keep: action === 'keep' }
  return next
}

export function loadBoardMemory(key: string | null): BoardMemory {
  if (!key) return {}
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '{}')
    const memory: BoardMemory = {}
    for (const [id, value] of Object.entries(raw)) {
      if (!id.startsWith('[') || !value || typeof value !== 'object') continue
      if ('day' in value && typeof value.day === 'string' &&
          'repeat' in value && typeof value.repeat === 'boolean' &&
          'keep' in value && typeof value.keep === 'boolean') {
        memory[id] = { day: value.day, repeat: value.repeat, keep: value.keep }
      }
    }
    return memory
  } catch { return {} }
}

// Explain a pattern only among the eligible routines on this screen. Never
// turn a pattern into a new preference or upload names and task labels.
export function repeatedRoutineHides(memory: BoardMemory, eligible: (string | null)[], today: string) {
  const now = Date.parse(today)
  const days = new Set<string>()
  const routines = new Set<string>()
  for (const id of eligible) {
    const entry = id && memory[id]
    if (!entry || entry.keep || !id) continue
    const age = now - Date.parse(entry.day)
    if (!(age >= 0 && age <= 30 * 86_400_000)) continue
    days.add(entry.day)
    routines.add(id)
  }
  return days.size >= 2 && routines.size >= 2 ? routines.size : 0
}
