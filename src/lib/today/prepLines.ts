import type { DayPrep } from './dayPrep'

const words = (s: string) => ` ${s.toLowerCase().replace(/[’']s\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

/** A prepared line as a to-do's title. */
export const lineAsTitle = (line: string) => line.trim().replace(/[.\s]+$/, '')

/** What on the day a line names in full, longest name first. One short word
 *  ("Call") is not enough to go on, so it matches nothing. */
export function namedOn<T extends { title: string }>(line: string, items: readonly T[]): T | undefined {
  const said = words(line)
  return items.filter((i) => { const t = words(i.title); return t.trim().split(' ').length >= 2 && said.includes(t) })
    .sort((a, b) => b.title.length - a.title.length)[0]
}

/** Every line a person can act on, the day's own first. */
export const prepLines = (prep: DayPrep) => [...new Set([prep.day, ...prep.sections.filter((s) => s.name !== 'Couldn’t check').flatMap((s) => s.lines)].filter(Boolean))]

// Which lines are handled: this browser, this person, the last few days.
const KEY = 'symphony-prep-handled'
const KEEP = 4
type Handled = Record<string, string[]>
const read = (user: string): Handled => {
  try { const v = JSON.parse(localStorage.getItem(`${KEY}:${user}`) ?? '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v as Handled : {} } catch { return {} }
}
export function handledLines(user: string, ymd: string): string[] {
  const v = read(user)[ymd]
  return Array.isArray(v) ? v.filter((l) => typeof l === 'string') : []
}
export function saveHandled(user: string, ymd: string, lines: readonly string[]): void {
  const all = { ...read(user), [ymd]: [...lines] }
  const kept = Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, KEEP))
  try { localStorage.setItem(`${KEY}:${user}`, JSON.stringify(kept)) } catch { /* private window: lasts until reload */ }
}
