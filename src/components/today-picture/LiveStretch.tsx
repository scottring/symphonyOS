// Several days open for talking: each read the way its own page reads it,
// then handed to LiveDay, which draws the draft over them.

import { useMemo } from 'react'
import type { Routine } from '@/types/actionable'
import type { TodayDataInput } from '@/lib/today/types'
import { parseLocalYmd } from '@/lib/cadence/config'
import { daysOf, lengthOf, type Stretch } from '@/lib/today/stretch'
import { savedDays } from '@/lib/today/savedDays'
import { usePlannedDinners } from '@/hooks/usePlannedDinners'
import { useRoutines } from '@/hooks/useRoutines'
import { useWeekInstances } from '@/components/home/week/useWeekInstances'
import { LiveDay, type LiveDayProps } from './LiveDay'

interface Props extends Pick<LiveDayProps, 'talk' | 'calendarNote' | 'whoOf' | 'onRange' | 'onSelect' | 'onDateChange' | 'onClose'> {
  stretch: Stretch
  base: TodayDataInput
  allRoutines: Routine[]
}
const NONE: [] = []

export function LiveStretch({ stretch: given, base, allRoutines, ...rest }: Props) {
  const { from, to } = given
  const stretch = useMemo(() => ({ from, to }), [from, to])
  const start = useMemo(() => parseLocalYmd(from), [from])
  const n = lengthOf(stretch)
  const { getRoutinesForDate } = useRoutines()
  const instances = useWeekInstances(start, n)
  const dinners = usePlannedDinners(start, n)
  const saved = useMemo(() => savedDays({ days: daysOf(stretch), base, instances, allRoutines, routinesOn: getRoutinesForDate, dinners }), [stretch, base, instances, allRoutines, getRoutinesForDate, dinners])
  const several = useMemo(() => ({ stretch, saved }), [stretch, saved])
  return <LiveDay {...rest} several={several} viewedDate={start} isToday={false} items={NONE} todo={NONE} />
}
