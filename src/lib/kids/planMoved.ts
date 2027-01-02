import { sameWords } from '@/lib/canvas/kidWords'
import type { KidDayDraft } from './kidDay'

/** Is the saved plan no longer the one that was opened? An hour marked since
 *  counts: the minutes on it are the kid's. */
export function planMoved(now: KidDayDraft | undefined, opened: KidDayDraft | null): boolean {
  if (!now || !opened) return !!now || !!opened
  const ids = new Set([...Object.keys(now.marks), ...Object.keys(opened.marks)])
  return !sameWords(now, opened) || [...ids].some((id) => now.marks[id] !== opened.marks[id])
}
