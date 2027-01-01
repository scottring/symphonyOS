// What makes a calendar entry a no-school day, and what a specials line looks
// like. One copy, read by the app (src/lib/today) and by specials-cleanup.
// PURE: no imports, so both Vite and Deno can load it.

/** "No school", "Schools closed", "No classes", a teacher work or
 *  professional-development day. An event merely named for a holiday
 *  ("Election Day") is not enough: plenty of holidays have school. */
const NO_SCHOOL = /\bno\s+school\b|\bschools?\s+(?:is\s+|are\s+)?closed\b|\bno\s+classes\b|\b(?:teacher|staff)\s+(?:work|planning|professional(?:\s+development)?)\s+day\b|\bprofessional\s+development\s+day\b|\bschool\s+holiday\b/i

// Require explicit school context. A family vacation, break camp, or the
// first day back must not silently cancel a pickup.
const SCHOOL_BREAK = /^(?:school\s+(?:(?:winter|fall|autumn|spring|summer|holiday|thanksgiving|mid[- ]?winter)\s+)?(?:break|vacation)|(?:winter|fall|spring|summer)\s+school\s+break)$/i

/** Does an all-day entry with this title close school? */
export const isNoSchoolTitle = (title: string | null | undefined): boolean =>
  NO_SCHOOL.test(title ?? '') || SCHOOL_BREAK.test(title?.trim() ?? '')

/** "Specials — Ella: Library · Kaleb: Art" → each kid's special, for chips
 *  (2026-10-06). The same title the wall and the week read (planV2.ts);
 *  anything else is not a specials line and returns null. */
const SPECIALS = /^specials?\s*[—–:-]\s*/i

export function parseSpecials(title: string): { who: string; special: string }[] | null {
  if (!SPECIALS.test(title)) return null
  const parts = title.replace(SPECIALS, '').split(/\s*[·,;|]\s*/).map((p) => {
    const m = p.match(/^([^:]+):\s*(.+)$/)
    return m ? { who: m[1].trim(), special: m[2].trim() } : null
  })
  return parts.every(Boolean) && parts.length ? (parts as { who: string; special: string }[]) : null
}
