// The wall's School screen (spec 2026-12-02-wall-jobs-and-school §6): the
// day's digest, the kids' homework and tomorrow's bag, sorted into what to
// bring tomorrow, each kid's homework, what the teachers said, and what's
// coming up. PURE: `now` comes in; no date parsing beyond "is this tomorrow".

import type { FamilyMember } from '@/types/family'
import type { SchoolDigest } from '@/lib/schoolDigest/schoolDigests'
import type { V1Kid } from '@/components/wall-v2/activity/KioskHomeV1'

export interface SchoolPage {
  bring: { kidId: string | null; text: string }[]
  homework: { member: FamilyMember; items: { id: string; title: string; due: string; soon: boolean }[]; more: number }[]
  teachers: { source: string; kidId: string | null; title: string; details: string | null }[]
  comingUp: { when: string; title: string }[]
}

const HOMEWORK_PER_KID = 3
const COMING_UP = 3
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** The next school day after `now`: tomorrow, or Monday from a Friday or weekend. */
export function nextSchoolDay(now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12)
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1)
  return d
}

/** Is the digest's free-text `when` the next school day? "Tomorrow …", or
 *  that weekday by name — unless it names another date ("Thu Dec 10"). */
function isNextSchoolDay(when: string, next: Date): boolean {
  if (/\btomorrow\b/i.test(when)) return true
  const name = DAYS[next.getDay()]
  if (!new RegExp(`\\b(${name}|${name.slice(0, 3)})\\b`, 'i').test(when)) return false
  const dates = (when.match(/\b\d{1,2}\b/g) ?? []).map(Number).filter((n) => n >= 1 && n <= 31)
  return dates.length === 0 || dates.includes(next.getDate())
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
  const next = nextSchoolDay(now)
  const bring: SchoolPage['bring'] = kids.flatMap((k) => (k.tomorrowBag ?? []).map((text) => ({ kidId: k.member.id, text })))
  const teachers: SchoolPage['teachers'] = []
  const comingUp: SchoolPage['comingUp'] = []
  for (const s of digest?.sections ?? []) {
    for (const t of s.toDo) {
      const kidId = kidFor(kids, s.source, t.title)
      if (t.when && isNextSchoolDay(t.when, next)) bring.push({ kidId, text: t.title })
      else if (t.when) comingUp.push({ when: t.when, title: t.title })
      else teachers.push({ source: s.source, kidId, title: t.title, details: t.details ?? null })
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
  return { bring, homework, teachers, comingUp: comingUp.filter((c) => !onLists.has(c.title.trim().toLowerCase())).slice(0, COMING_UP) }
}
