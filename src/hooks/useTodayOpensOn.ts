import { useEffect } from 'react'
import { ASSIGNEE_FILTER_KEY, useAssigneeFilter } from './useAssigneeFilter'
import { loadPersonalSetup, peopleFor } from '@/lib/personalSetup'

const chosen = () => { try { return localStorage.getItem(ASSIGNEE_FILTER_KEY) !== null } catch { return true } }

/** On a browser where nobody has picked people yet, Today opens the way this
 *  person chose at /setup/you. A choice made on the page always wins. */
export function useTodayOpensOn(userId: string | null | undefined, meId: string | null): void {
  const [, setPeople] = useAssigneeFilter()
  useEffect(() => {
    if (!userId || !meId || chosen()) return
    let gone = false
    loadPersonalSetup(userId).then((s) => { if (!gone && s.todayView === 'mine' && !chosen()) setPeople(peopleFor('mine', meId)) }).catch(() => { /* everyone, as before */ })
    return () => { gone = true }
  }, [userId, meId, setPeople])
}
