// The kids' saved plans for the day being talked through (LiveDay.tsx).

import { useEffect, useMemo } from 'react'
import type { FamilyMember } from '@/types/family'
import type { KidDay } from '@/lib/kids/kidDay'
import type { KidDeal } from '@/lib/kids/kidDeals'
import { planMoved } from '@/lib/kids/planMoved'
import { kidBedroom } from '@/lib/kids/kidPicture'
import { markKidHour, readKidDays, saveKidDay, usePolled } from '@/lib/kids/useKidDay'
import { closeKidDeal, readKidDeals } from '@/lib/kids/useKidDeals'
import type { LiveKidDay } from '@/lib/today/liveKids'
import { memberShape } from '@/lib/wall/memberPageModel'
import { useTown } from './useTown'

interface Saved { days: KidDay[]; deals: KidDeal[] }
const NONE: Record<string, Saved> = {}

export function useLiveKids(members: readonly FamilyMember[], ymd: string, on: boolean): LiveKidDay[] {
  const town = useTown()
  const kids = useMemo(() => members.filter((m) => memberShape(m) === 'kid'), [members])
  const key = on && kids.length ? `live|${ymd}|${kids.map((k) => k.id).join()}` : null
  const { value: saved, refetch } = usePolled(key, async () => {
    // The day before too: an evening's minutes are for the next day.
    const read = await Promise.all(kids.map(async (k) => {
      const [days, deals] = await Promise.all([readKidDays(k.id, ymd, 1), readKidDeals(k.id, ymd, 1)])
      return days && deals && { days, deals }
    }))
    if (read.some((r) => !r)) return null
    return Object.fromEntries(read.map((r, i) => [kids[i].id, r!]))
  }, NONE, 60_000)
  useEffect(() => {
    if (!on) return
    const again = () => void refetch()
    window.addEventListener('symphony-plan-updated', again)
    return () => window.removeEventListener('symphony-plan-updated', again)
  }, [on, refetch])
  return useMemo(() => kids.map((k, i) => {
    const name = k.name.split(' ')[0]
    const mine = saved[k.id], plan = mine?.days.find((d) => d.day === ymd && d.blocks.length > 0)
    const then = async (went: Promise<boolean>) => { const ok = await went; await refetch(); return ok }
    return {
      id: k.id, name, room: kidBedroom(name, i, town), ...(plan ? { plan } : {}), ...(mine ? { near: mine.days, deals: mine.deals } : {}),
      mark: (blockId, minutes) => then(markKidHour(k.id, k.user_id, ymd, blockId, minutes)),
      save: async (plan, over) => {
        // Someone may have changed or marked it meanwhile: look first.
        const now = await readKidDays(k.id, ymd, 0)
        if (!now) return 'failed'
        if (planMoved(now.find((d) => d.day === ymd && d.blocks.length > 0), over)) { await refetch(); return 'changed' }
        return await then(saveKidDay(k.id, k.user_id, ymd, plan, plan.marks)) ? 'saved' : 'failed'
      },
      close: (dealId, outcome) => then(closeKidDeal(dealId, outcome)),
    }
  }), [kids, saved, town, ymd, refetch])
}
