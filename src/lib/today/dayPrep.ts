// src/lib/today/dayPrep.ts
//
// The day, prepared ahead (Scott, 2026-12-31: "let hermes prep my day behind
// the scenes"). Hermes writes one note a day in the person's own vault,
// daily/YYYY-MM-DD-prep.md; the vault mirror brings it here. Read only: this
// file is the whole contract between the two.

export const PREP_SECTIONS = ['Heads up', 'Ready for you', 'If there’s room', 'Couldn’t check'] as const
export type PrepSection = (typeof PREP_SECTIONS)[number]

export interface DayPrep {
  /** What matters most, in one sentence. */
  day: string
  sections: { name: PrepSection; lines: string[] }[]
  /** When it was written, in the writer's own clock. */
  prepared: Date | null
  /** Who wrote it: Hermes in the vault, or Symphony for a person without one. */
  by?: 'Hermes' | 'Symphony'
}

const MAX_LINES = 4
const MAX_TEXT = 200
const plain = (s: string) => s.replace(/’/g, "'").trim().toLowerCase()
const clean = (s: string) => s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]{1,3}/g, '').trim().slice(0, MAX_TEXT)

export const prepPath = (ymd: string) => `daily/${ymd}-prep.md`

/** The note as the card shows it, or null when it is not this day's prep.
 *  The mirror keeps the note's front matter apart from its text. */
export function parseDayPrep(body: string | null | undefined, front: Record<string, unknown> | null | undefined, ymd: string): DayPrep | null {
  if (!body) return null
  const field = (k: string) => (typeof front?.[k] === 'string' ? front[k] as string : '')
  if (field('date') && !field('date').startsWith(ymd)) return null
  const found = new Map<string, string[]>()
  let at: string[] | null = null
  for (const line of body.split('\n')) {
    const head = /^##\s+(.+)$/.exec(line)
    if (head) { at = []; found.set(plain(head[1]), at); continue }
    const said = clean(line.replace(/^\s*[-*]\s+(\[.\]\s+)?/, ''))
    if (at && said && !line.startsWith('#')) at.push(said)
  }
  const day = (found.get('the day') ?? []).join(' ').slice(0, MAX_TEXT)
  const sections = PREP_SECTIONS.flatMap((name) => {
    const lines = (found.get(plain(name)) ?? []).slice(0, MAX_LINES)
    return lines.length ? [{ name, lines }] : []
  })
  if (!day && !sections.length) return null
  const at2 = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)/.exec(field('prepared'))
  return { day, sections, prepared: at2 ? new Date(+at2[1], +at2[2] - 1, +at2[3], +at2[4], +at2[5]) : null }
}

/** A person's own prepared day (day_preps), or null when it isn't one. */
export function ownDayPrep(row: unknown): DayPrep | null {
  const r = row as { body?: { day?: unknown; sections?: unknown }; prepared_at?: unknown } | null | undefined
  const text = (v: unknown) => (typeof v === 'string' ? clean(v) : '')
  const day = text(r?.body?.day)
  if (!day) return null
  const given = Array.isArray(r?.body?.sections) ? r.body.sections as { name?: unknown; lines?: unknown }[] : []
  const sections = PREP_SECTIONS.flatMap((name) => {
    const found = given.find((s) => typeof s?.name === 'string' && plain(s.name) === plain(name))
    const lines = Array.isArray(found?.lines) ? found.lines.map(text).filter(Boolean).slice(0, MAX_LINES) : []
    return lines.length ? [{ name, lines }] : []
  })
  const at = typeof r?.prepared_at === 'string' ? new Date(r.prepared_at) : null
  return { day, sections, prepared: at && !Number.isNaN(at.getTime()) ? at : null, by: 'Symphony' }
}
