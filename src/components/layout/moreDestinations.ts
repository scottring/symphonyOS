// The secondary destinations behind "More" — one list for the desktop menu
// and the phone sheet, so the two cannot drift apart again (the phone sheet
// had silently lost Notes, Documents, House and Meal shelf).

export interface MoreDestination {
  label: string
  route: string
}

export const MORE_GROUPS: [string, MoreDestination[]][] = [
  ['Places', [
    { label: 'Campus', route: '/campus' },
    { label: 'Travel', route: '/travel' },
  ]],
  ['Organize', [{ label: 'Routines', route: '/routines' }]],
  ['Home', [
    { label: 'Kids’ day', route: '/family/day' },
    { label: 'Meals', route: '/meals/plan' },
    { label: 'Meal shelf', route: '/meals/shelf' },
    { label: 'Lists', route: '/lists' },
    { label: 'House', route: '/home' },
  ]],
  ['Reference', [
    { label: 'Your setup', route: '/setup/you' },
    { label: 'Getting started', route: '/getting-started' },
    { label: 'Discussions', route: '/discussions' },
    // The 5pm email, kept (2026-11-03): it kept getting lost in Gmail.
    { label: 'School digest', route: '/school-digest' },
    { label: 'Contacts', route: '/contacts' },
    { label: 'Documents', route: '/documents' },
    { label: 'Logins', route: '/logins' },
    { label: 'Notes', route: '/notes' },
    { label: 'History', route: '/history' },
  ]],
]

/** True when `pathname` is (or is inside) the destination's page. */
export function isDestinationActive(route: string, pathname: string): boolean {
  const path = route.split('?')[0]
  if (path === '/today') return false // a destination that is an overlay on Today, not a page
  return pathname === path || pathname.startsWith(`${path}/`)
    // Meals has one app with two entry routes; highlight only the exact one.
    || (path === '/meals/plan' && pathname === '/meals')
}
