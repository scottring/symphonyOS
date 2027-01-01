import type { TimelineItem } from '@/types/timeline'

/** Whether a card's own controls can change this thing: a real task, routine
 *  or appointment, not a planned meal or a folded set of routines. */
export function canActOn(item: TimelineItem): boolean {
  if (item.type === 'task') return !!item.originalTask
  if (item.type === 'routine') return !!item.originalRoutine
  return item.type === 'event' && !!item.originalEvent && !/^(event-)?meal:/.test(item.id)
}
