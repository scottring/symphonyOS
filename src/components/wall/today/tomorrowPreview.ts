import type { DaySection } from '@/lib/timeUtils'
import { TIMED_SECTIONS } from '@/lib/timeUtils'

/**
 * Section order for "what's coming up" previews: chronological timed
 * sections first, all-day last.
 *
 * SECTIONS_ORDER (lib/today/types) puts 'allday' FIRST, which is right for
 * rendering a whole day top-to-bottom but wrong here — all-day events carry
 * a midnight `startTime`, so a preview that walked SECTIONS_ORDER would pick
 * "Trash day" over a real 7 AM school run. 'unscheduled' is excluded
 * entirely: an untriaged/untimed item can't be "the next thing."
 */
export const PREVIEW_SECTIONS: DaySection[] = [...TIMED_SECTIONS, 'allday']
