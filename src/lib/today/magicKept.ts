// What they brought back, and the ideas they don't want again (magicDay.ts,
// learned.ts). This browser, this person. A routine stays back; a to-do is
// back for that day.
export interface MagicKept { routines: string[]; tasks: Record<string, string[]>; quiet: string[] }
const KEY = 'symphony-magic-day'
const NONE: MagicKept = { routines: [], tasks: {}, quiet: [] }
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

export function readKept(user: string): MagicKept {
  try {
    const v = JSON.parse(localStorage.getItem(`${KEY}:${user}`) ?? 'null') as Partial<MagicKept> | null
    if (!v || typeof v !== 'object') return NONE
    return { routines: texts(v.routines), quiet: texts(v.quiet), tasks: Object.fromEntries(Object.entries(v.tasks ?? {}).map(([d, l]) => [d, texts(l)])) }
  } catch { return NONE }
}
export function saveKept(user: string, kept: MagicKept): void {
  const tasks = Object.fromEntries(Object.entries(kept.tasks).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, 7))
  try { localStorage.setItem(`${KEY}:${user}`, JSON.stringify({ ...kept, tasks })) } catch { /* private window: lasts until reload */ }
}
