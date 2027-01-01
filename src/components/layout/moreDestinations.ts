// Where you can go, in one list: the menu on a computer (AppMenu), the dock
// and the More sheet on a phone (PhoneDock, MoreSheet) and the Campus all read
// it, so no page can show a different menu (Scott, 2027-01-01: "the ui shifts
// between different versions of the old and the new depending on where you
// click").

export interface MoreDestination {
  label: string
  route: string
}

/** The pages in the bar itself. A phone's dock keeps Today, Week and Inbox;
 *  Later and Campus lead its More sheet. */
export const PAGES: MoreDestination[] = [
  { label: 'Today', route: '/today' },
  { label: 'Week', route: '/week' },
  { label: 'Inbox', route: '/inbox' },
  { label: 'Later', route: '/later' },
  { label: 'Campus', route: '/campus' },
]

/** "Plan from paper" is an action, drawn with the last group. */
export const MORE_GROUPS: [string, MoreDestination[]][] = [
  ['Family', [
    { label: 'Kids’ day', route: '/family/day' },
    { label: 'Meals', route: '/meals/plan' },
    { label: 'Meal shelf', route: '/meals/shelf' },
    { label: 'Lists', route: '/lists' },
    { label: 'House', route: '/home' },
    { label: 'Routines', route: '/routines' },
  ]],
  ['Look up', [
    { label: 'Notes', route: '/notes' },
    { label: 'Contacts', route: '/contacts' },
    { label: 'Documents', route: '/documents' },
    { label: 'Logins', route: '/logins' },
    // The 5pm email, kept (2026-11-03): it kept getting lost in Gmail.
    { label: 'School digest', route: '/school-digest' },
    { label: 'Discussions', route: '/discussions' },
    { label: 'History', route: '/history' },
  ]],
  ['Go and do', [
    { label: 'Travel', route: '/travel' },
  ]],
]

/** The quiet line at the foot of More. */
export const SETUP_LINKS: MoreDestination[] = [
  { label: 'Settings', route: '/settings' },
  { label: 'Your setup', route: '/setup/you' },
  { label: 'Getting started', route: '/getting-started' },
]

/** True when `pathname` is (or is inside) the destination's page. */
export function isDestinationActive(route: string, pathname: string): boolean {
  const path = route.split('?')[0]
  return pathname === path || pathname.startsWith(`${path}/`)
    // Meals has one app with two entry routes; highlight only the exact one.
    || (path === '/meals/plan' && pathname === '/meals')
    // The Shell opens Today at the front door.
    || (path === '/today' && pathname === '/')
}

/** The page of the bar you are on, if any. */
export const currentPage = (pathname: string) => PAGES.find((p) => isDestinationActive(p.route, pathname))

/** You are somewhere only More leads to. */
export const isUnderMore = (pathname: string) =>
  [...MORE_GROUPS.flatMap(([, items]) => items), ...SETUP_LINKS].some((d) => isDestinationActive(d.route, pathname))
