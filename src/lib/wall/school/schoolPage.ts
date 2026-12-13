// The wall's School screen (spec 2026-12-02-wall-jobs-and-school §6): the
// day's digest, the kids' homework and tomorrow's bag, sorted into what to
// bring tomorrow, each kid's homework, what the teachers said, and what's
// coming up. PURE: `now` comes in; no date parsing beyond "is this tomorrow".

import type { FamilyMember } from '@/types/family'
import type { SchoolDigest } from '@/lib/schoolDigest/schoolDigests'
import type { V1Kid } from '@/components/wall-v2/activity/kioskHomeTypes'

export interface SchoolPage {
  /** Which morning the bag is for: "This morning" before school, else "Thursday morning". */
  bringLabel: string
  bring: { kidId: string | null; text: string }[]
  homework: { member: FamilyMember; items: { id: string; title: string; due: string; soon: boolean }[]; more: number }[]
  teachers: { source: string; kidId: string | null; title: string; details: string | null }[]
  comingUp: { when: string; title: string }[]
}

const HOMEWORK_PER_KID = 3
const COMING_UP = 3
/** Until 9 on a school day the bag is this morning's; after, the next school day's. */
const MORNING_ENDS = 9
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const WEEKDAY = /\b(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?)\b/i
const MONTH_DAY = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/i
const DAY_MONTH = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i
const SLASH = /\b(\d{1,2})\/(\d{1,2})\b/
const RELATIVE = /\b(today|tonight|tomorrow)\b/i

const noon = (y: number, m: number, d: number) => new Date(y, m, d, 12)
const dayOf = (d: Date) => noon(d.getFullYear(), d.getMonth(), d.getDate())
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
const isSchoolDay = (d: Date) => d.getDay() !== 0 && d.getDay() !== 6
const short = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '')

/** The next school day after `now`: tomorrow, or Monday from a Friday or weekend. */
export function nextSchoolDay(now: Date): Date {
  const d = noon(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  while (!isSchoolDay(d)) d.setDate(d.getDate() + 1)
  return d
}

/** The morning the bag is for: today before school, else the next school day. */
function bringDay(now: Date): Date {
  return isSchoolDay(now) && now.getHours() < MORNING_ENDS ? dayOf(now) : nextSchoolDay(now)
}

/** A month and day near the digest's own date (a January item in a December digest is next year). */
function nearDate(month: number, day: number, from: Date): Date | null {
  if (month < 0 || month > 11 || day < 1 || day > 31) return null
  const d = noon(from.getFullYear(), month, day)
  if (from.getTime() - d.getTime() > 180 * 86_400_000) d.setFullYear(d.getFullYear() + 1)
  return d
}

/** The day a digest's free-text `when` means, counted from the day the digest
 *  was written; null when it names no day ("next week", "soon"). A number is
 *  a date only beside a month ("Dec 3", "3/12"), never a time ("7:40am"). */
export function whenDay(when: string, written: Date): Date | null {
  const rel = when.match(RELATIVE)?.[1].toLowerCase()
  if (rel === 'tomorrow') return noon(written.getFullYear(), written.getMonth(), written.getDate() + 1)
  if (rel) return dayOf(written)
  const md = when.match(MONTH_DAY)
  if (md) return nearDate(MONTHS.indexOf(md[1].toLowerCase()), Number(md[2]), written)
  const dm = when.match(DAY_MONTH)
  if (dm) return nearDate(MONTHS.indexOf(dm[2].toLowerCase()), Number(dm[1]), written)
  const sl = when.replace(/\b\d{1,2}:\d{2}\b/g, '').match(SLASH)
  if (sl) return nearDate(Number(sl[1]) - 1, Number(sl[2]), written)
  const wd = when.match(WEEKDAY)
  if (wd) {
    const want = DAYS.findIndex((n) => n.toLowerCase().startsWith(wd[1].toLowerCase().slice(0, 3)))
    const d = noon(written.getFullYear(), written.getMonth(), written.getDate() + 1)
    while (d.getDay() !== want) d.setDate(d.getDate() + 1)
    return d
  }
  return null
}

/** The kid a section or item is about: their first name in the source or the title. */
function kidFor(kids: V1Kid[], ...texts: string[]): string | null {
  for (const k of kids) {
    const first = k.member.name.split(' ')[0]
    if (first && texts.some((t) => new RegExp(`\\b${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(t))) return k.member.id
  }
  return null
}

export function schoolPage(input: { digest: SchoolDigest | null; kids: V1Kid[]; now: Date }): SchoolPage {
  const { digest, kids, now } = input
  const band = bringDay(now)
  const today = dayOf(now)
  const bringLabel = sameDay(band, today) ? 'This morning' : `${DAYS[band.getDay()]} morning`
  const bring: SchoolPage['bring'] = kids.flatMap((k) => ((sameDay(band, today) ? k.bag : k.tomorrowBag) ?? []).map((text) => ({ kidId: k.member.id, text })))
  const teachers: SchoolPage['teachers'] = []
  const comingUp: SchoolPage['comingUp'] = []
  const [y, m, d] = (digest?.date ?? '').split('-').map(Number)
  const written = digest && y ? noon(y, m - 1, d) : today
  for (const s of digest?.sections ?? []) {
    for (const t of s.toDo) {
      const kidId = kidFor(kids, s.source, t.title)
      if (!t.when) { teachers.push({ source: s.source, kidId, title: t.title, details: t.details ?? null }); continue }
      const on = whenDay(t.when, written)
      if (on && sameDay(on, band)) bring.push({ kidId, text: t.title })
      else if (on && on < today) continue
      else comingUp.push({ when: on && RELATIVE.test(t.when) ? (sameDay(on, today) ? 'Today' : short(on)) : t.when, title: t.title })
    }
    for (const g of s.goodToKnow) teachers.push({ source: s.source, kidId: kidFor(kids, s.source, g), title: g, details: null })
  }
  const homework = kids.map((k) => {
    const all = [
      ...(k.work?.today ?? []).filter((w) => !w.row.done).map((w) => ({ id: w.row.id, title: w.row.title, due: 'Tonight', soon: true })),
      ...(k.work?.week ?? []).map((w) => ({ id: w.id, title: w.title, due: w.due, soon: false })),
    ]
    return { member: k.member, items: all.slice(0, HOMEWORK_PER_KID), more: Math.max(0, all.length - HOMEWORK_PER_KID) }
  })
  // Homework already on a kid's list isn't "coming up" a second time.
  const onLists = new Set(kids.flatMap((k) => [...(k.work?.today ?? []).map((w) => w.row.title), ...(k.work?.week ?? []).map((w) => w.title)]).map((t) => t.trim().toLowerCase()))
  return { bringLabel, bring, homework, teachers, comingUp: comingUp.filter((c) => !onLists.has(c.title.trim().toLowerCase())).slice(0, COMING_UP) }
}
