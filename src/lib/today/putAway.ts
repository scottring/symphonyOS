import type { AwayRow } from './magicDay'

const plain = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Routines the answer talks about that the timeline doesn't show: "it's
 *  already on today" and nothing there. By full name, or its first part
 *  ("Family outing: walk, bike ride or hike"). */
export function awayIn(words: string, away: readonly AwayRow[]): AwayRow[] {
  const said = ` ${plain(words)} `
  const named = (s: string) => s.includes(' ') && said.includes(` ${s} `)
  return away.filter((a) => (a.kind === 'routine' || a.kind === 'hidden') && (named(plain(a.title)) || named(plain(a.title.split(/[:,(]/)[0])))).slice(0, 2)
}
