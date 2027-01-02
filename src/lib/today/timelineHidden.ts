// What someone hid from their own timeline. A routine is hidden every time;
// a to-do or an event on that day only, so a deadline is back tomorrow.
import type { TimelineItem } from '@/types/timeline'
import { routineIdOfRow } from '@/components/schedule/todayPreview'

export interface Hidden { item: string; day: string | null }
export const hiddenOf = (i: Pick<TimelineItem, 'id'>, ymd: string): Hidden => {
  const routine = routineIdOfRow(i.id)
  return routine ? { item: `routine:${routine}`, day: null } : { item: i.id, day: ymd }
}
export const sameHidden = (a: Hidden, b: Hidden) => a.item === b.item && a.day === b.day
export const isHidden = (i: Pick<TimelineItem, 'id'>, ymd: string, all: readonly Hidden[]) => { const h = hiddenOf(i, ymd); return all.some((x) => sameHidden(x, h)) }
