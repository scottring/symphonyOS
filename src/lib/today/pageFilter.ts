// Today narrowed by person, by area, or both (Scott, 2027-01-01). One rule for
// the to-dos, the calendar and what's coming up, so the page never half
// narrows. A view only: nothing is saved, and the page says what it leaves out.

import type { DomainId } from '@/lib/domains'

export interface PageFilter {
  /** A member's id, 'unassigned', or '' for everyone. */
  who: string
  /** Any of these; none means every area. */
  areas: readonly DomainId[]
}
export const NO_FILTER: PageFilter = { who: '', areas: [] }
export const narrowed = (f: PageFilter) => !!f.who || f.areas.length > 0
export const toggleArea = (f: PageFilter, area: DomainId): PageFilter => ({ ...f, areas: f.areas.includes(area) ? f.areas.filter((a) => a !== area) : [...f.areas, area] })

export interface Filterable {
  owners: readonly string[]
  context?: DomainId | null
  /** An appointment nobody is named on is for everyone; a to-do is not. */
  event?: boolean
}

/** Work and personal things with nobody named are the viewer's own. */
export const isPrivate = (context?: DomainId | null) => context === 'personal' || context === 'work'

export function shows({ owners, context, event }: Filterable, { who, areas }: PageFilter, meId?: string | null): boolean {
  if (areas.length && !(context && areas.includes(context))) return false
  if (!who || owners.includes(who)) return true
  if (owners.length) return false
  if (isPrivate(context)) return who === meId
  return who === 'unassigned' || !!event
}
