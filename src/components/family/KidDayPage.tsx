// /family/day — a kid's day for the grown-ups (KidDayPlanner). Which kid is in
// the address (?kid=), else the one opened last on this device.

import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { LoadingFallback } from '@/components/layout/LoadingFallback'
import { useFamilyMembers } from '@/hooks/useFamilyMembers'
import { supabase } from '@/lib/supabase'
import { memberShape } from '@/lib/wall/memberPageModel'
import { localYmd } from '@/lib/kids/kidNights'
import { addDays, hhmm, minutesFor, type KidDayDraft, type KidMark } from '@/lib/kids/kidDay'
import { markKidHour, saveKidDay, useKidDays } from '@/lib/kids/useKidDay'
import { KidDayPlanner, type KidDayTalkTurn } from './KidDayPlanner'

const LAST_KID = 'kid-day-last'

export function KidDayPage() {
  const { members, loading } = useFamilyMembers()
  const kids = members.filter((m) => memberShape(m) === 'kid')
  const [params, setParams] = useSearchParams()
  const [remembered] = useState(() => { try { return localStorage.getItem(LAST_KID) } catch { return null } })
  const kid = kids.find((k) => k.id === params.get('kid')) ?? kids.find((k) => k.id === remembered) ?? kids[0] ?? null
  useEffect(() => { if (kid) try { localStorage.setItem(LAST_KID, kid.id) } catch { /* private window */ } }, [kid])

  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 20_000); return () => clearInterval(t) }, [])
  const today = localYmd(now)
  const [ahead, setAhead] = useState(false)
  const day = ahead ? addDays(today, 1) : today
  const { days, failed, loaded, refetch } = useKidDays(kid?.id ?? null, today, 60, 30_000)
  const first = kid?.name.split(' ')[0] ?? ''

  const onSave = useCallback(async (draft: KidDayDraft, base: Record<string, KidMark>) => {
    if (!kid) return false
    const ok = await saveKidDay(kid.id, kid.user_id, day, draft, base)
    await refetch()
    return ok
  }, [kid, day, refetch])
  const onMark = useCallback(async (id: string, m: KidMark | null) => {
    if (!kid) return false
    const ok = await markKidHour(kid.id, kid.user_id, day, id, m)
    await refetch()
    return ok
  }, [kid, day, refetch])
  const onTalk = useCallback(async (talk: KidDayTalkTurn[], d: KidDayDraft) => {
    const { data, error } = await supabase.functions.invoke('symphony-agent', { body: {
      mode: 'kid_day', name: first, today, now: hhmm(new Date()), day, talk,
      plan: d.blocks.map((b) => ({ ...b, minutes: d.marks[b.id] ?? null })), tomorrow: d.tomorrow, earnsFor: d.earnsFor === day ? 'today' : 'tomorrow',
    } })
    return error ? null : data
  }, [first, today, day])

  if (loading) return <LoadingFallback />
  return (
    <div className="kd-page">
      <h1>{first ? `${first}’s day` : 'A kid’s day'}</h1>
      {kids.length > 1 && (
        <div className="kd-days" role="group" aria-label="Whose day">
          {kids.map((k) => <button key={k.id} type="button" aria-pressed={k.id === kid?.id} onClick={() => setParams({ kid: k.id }, { replace: true })}>{k.name.split(' ')[0]}</button>)}
        </div>
      )}
      {!kid && <p>There are no kids in this household yet. Add one in Settings.</p>}
      {kid && failed && <p className="kd-problem" role="alert">Couldn’t reach the saved day just now. {loaded ? 'This may be out of date.' : <button type="button" onClick={() => void refetch()}>Try again</button>}</p>}
      {kid && loaded && (
        <KidDayPlanner
          key={`${kid.id}|${day}`} name={first} today={today} now={now} day={day} onDay={(d) => setAhead(d !== today)}
          saved={days.find((d) => d.day === day && d.blocks.length > 0) ?? null}
          last={days.find((d) => d.day < day && d.blocks.length > 0) ?? null}
          carried={minutesFor(day, days.filter((d) => d.day !== day))}
          onSave={onSave} onMark={onMark} onTalk={onTalk}
        />
      )}
    </div>
  )
}
