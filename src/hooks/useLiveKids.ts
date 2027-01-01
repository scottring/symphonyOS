// The kids' saved plans for the day being talked through (LiveDay.tsx).

import { useEffect, useMemo } from 'react'
import type { FamilyMember } from '@/types/family'
import type { KidDay } from '@/lib/kids/kidDay'
import { kidBedroom } from '@/lib/kids/kidPicture'
import { readKidDays, usePolled } from '@/lib/kids/useKidDay'
import type { LiveKidDay } from '@/lib/today/liveKids'
import { memberShape } from '@/lib/wall/memberPageModel'
import { useTown } from './useTown'

const NONE: Record<string, KidDay> = {}

export function useLiveKids(members: readonly FamilyMember[], ymd: string, on: boolean): LiveKidDay[] {
  const town = useTown()
  const kids = useMemo(() => members.filter((m) => memberShape(m) === 'kid'), [members])
  const key = on && kids.length ? `live|${ymd}|${kids.map((k) => k.id).join()}` : null
  const { value: plans, refetch } = usePolled(key, async () => {
    const read = await Promise.all(kids.map((k) => readKidDays(k.id, ymd, 0)))
    if (read.some((r) => !r)) return null
    return Object.fromEntries(read.flatMap((days, i) => days!.filter((d) => d.day === ymd && d.blocks.length > 0).map((d) => [kids[i].id, d])))
  }, NONE, 60_000)
  useEffect(() => {
    if (!on) return
    const saved = () => void refetch()
    window.addEventListener('symphony-plan-updated', saved)
    return () => window.removeEventListener('symphony-plan-updated', saved)
  }, [on, refetch])
  return useMemo(() => kids.map((k, i) => {
    const name = k.name.split(' ')[0]
    return { id: k.id, name, room: kidBedroom(name, i, town), ...(plans[k.id] ? { plan: plans[k.id] } : {}) }
  }), [kids, plans, town])
}
