import { createContext, useContext } from 'react'

/** What the one menu needs from the app around it. The Shell gives all of it;
 *  Campus and Travel stand outside the Shell and give what they have. */
export interface AppMenuValue {
  /** Captures not yet sorted: the count on Inbox. */
  inboxCount: number
  /** Discussions waiting on you: the count on that row, and a dot on More. */
  discussionsUnread: number
  onAdd: () => void
  onSearch?: () => void
  onChat?: () => void
  onSignOut?: () => void
  /** What the people and area filters are hiding, if anything ("Iris only"). */
  filtered?: boolean
}

export const AppMenuContext = createContext<AppMenuValue | null>(null)
const NONE: AppMenuValue = { inboxCount: 0, discussionsUnread: 0, onAdd: () => {} }
export const useAppMenu = () => useContext(AppMenuContext) ?? NONE
