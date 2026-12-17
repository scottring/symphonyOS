// Which lists a page already shows, so a pinned copy never competes with
// them (parity pass 2026-09-17). The page wins: it holds the fuller record.
// The pin is kept, and comes back on a page that isn't showing that list.
import type { ReferenceKind } from './ReferenceListsContext'

/** The period lists this route already has on screen. */
export function periodsShownOnPage(pathname: string): ReferenceKind[] {
  if (pathname.startsWith('/week') || pathname.startsWith('/workweek')) return ['week']
  return []
}

/** Is a pinned list redundant on this route? */
export function pinIsOnPage(pathname: string, kind: ReferenceKind): boolean {
  return periodsShownOnPage(pathname).includes(kind)
}
