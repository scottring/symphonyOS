import { hhmm, type KidDay } from '@/lib/kids/kidDay'

/** Can this hour be marked yet? Only one that is saved and has begun. */
export function isOpenToMark(saved: KidDay | undefined, blockId: string, ymd: string, today: string, now: Date): boolean {
  const block = saved?.blocks.find((b) => b.id === blockId)
  return !!block && (ymd < today || (ymd === today && block.start <= hhmm(now)))
}
