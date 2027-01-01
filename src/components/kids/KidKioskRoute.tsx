// /kid — a kid's tablet (2026-10-21).
//
// A tablet paired FOR a kid in Settings → Displays opens here and shows that
// kid's day, always: there is no way to switch to another kid from the
// tablet. A grown-up signed in on their own account can open /kid/<member
// id> to see what a kid's tablet shows: since 2026-12-10, the kid's wake-up
// and go-to-sleep routines and their room lights (KidPanelView).
//
// Check-offs from a tablet go through the server (displayWrites.ts), which
// allows only that kid's own items.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useBuildAutoReload } from '@/hooks/useBuildAutoReload'
import { useWallData } from '@/hooks/useWallData'
import { useActionableInstances } from '@/hooks/useActionableInstances'
import { useMemberInstanceHistory } from '@/components/wall-v2/useMemberInstanceHistory'
import { PairDisplayScreen } from '@/components/auth/PairDisplayScreen'
import { AuthForm } from '@/components/AuthForm'
import { useDisplayHeartbeat } from '@/lib/display/useDisplayHeartbeat'
import { leaveDisplay, myDisplay, usePairing, type MyDisplay } from '@/lib/display/pairing'
import { displaySetTaskDone, isDisplayUser } from '@/lib/display/displayWrites'
import { buildMemberDayModel, type KidRow, type MemberDayModel } from '@/lib/wall/kidDayModel'
import { buildKidRoutines, type KidStep, type NightMark } from '@/lib/kids/kidPanelModel'
import { localYmd, useKidNight } from '@/lib/kids/kidNights'
import { addDays, minutesFor } from '@/lib/kids/kidDay'
import { dealCredits, tabletDeals, type KidDeal } from '@/lib/kids/kidDeals'
import { agreeKidDeal, useKidDeals } from '@/lib/kids/useKidDeals'
import { useKidDays } from '@/lib/kids/useKidDay'
import { supabase } from '@/lib/supabase'
import { groupByDaySection } from '@/lib/timeUtils'
import { useKidRoomLights } from '@/hooks/useKidRoomLights'
import { useGuestHiding } from '@/hooks/useGuestHiding'
import { hasPrivateSteps, isPrivateTime, withoutPrivateSteps } from '@/lib/kids/kidPrivacy'
import { KidPanelView } from './KidPanelView'

const FONTS = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,300..600&family=Instrument+Sans:wght@400;500;600;700&display=swap'
function useKidFonts() {
  useEffect(() => {
    if (import.meta.env.MODE === 'test' || typeof document === 'undefined' || document.getElementById('kw-fonts')) return
    const link = document.createElement('link')
    link.id = 'kw-fonts'
    link.rel = 'stylesheet'
    link.href = FONTS
    document.head.appendChild(link)
  }, [])
}

/** The clock, every few seconds. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 5000)
    return () => clearInterval(t)
  }, [])
  return now
}

/** Optimistic ticks over the day model, so a tap reads at once. */
export function withTicks(model: MemberDayModel, ticks: Map<string, boolean>): MemberDayModel {
  if (ticks.size === 0) return model
  const tick = <T extends { entityType: 'routine' | 'task'; id: string; done: boolean }>(r: T): T => {
    const v = ticks.get(`${r.entityType}:${r.id}`)
    return v === undefined ? r : { ...r, done: v }
  }
  return {
    ...model,
    reading: model.reading ? tick(model.reading) : null,
    collections: model.collections.map((c) => ({ ...c, rows: c.rows.map(tick) })),
    bands: {
      morning: model.bands.morning.map(tick),
      afternoon: model.bands.afternoon.map(tick),
      evening: model.bands.evening.map(tick),
      anytime: model.bands.anytime.map(tick),
    },
    // A ticked homework row leaves the model's list; keep it, done, until the refetch.
    homework: model.homework,
  }
}

export default function KidKioskRoute() {
  // A tablet on a bedroom wall has no reload button, so without this it keeps
  // showing the old screen until someone restarts it (same as the kitchen wall).
  useBuildAutoReload()
  useKidFonts()
  const { user, loading } = useAuth()
  const params = useParams<{ memberId?: string }>()
  const [display, setDisplay] = useState<MyDisplay | null | undefined>(undefined)
  const [wantsPersonSignIn, setWantsPersonSignIn] = useState(false)
  const isDisplay = isDisplayUser(user)
  const pairing = usePairing()
  useDisplayHeartbeat(isDisplay)

  useEffect(() => {
    let live = true
    if (!user || pairing) { setDisplay(undefined); return }
    if (!isDisplay) { setDisplay(null); return }
    void myDisplay().then((d) => { if (live) setDisplay(d) })
    return () => { live = false }
  }, [user, isDisplay, pairing])

  if (loading) return <div className="kid-kiosk" />
  // Mid-pairing the session is signed in but not yet a tablet: the pairing
  // screen stays up until the code is through (or refused, with the reason).
  if (!user || pairing) return wantsPersonSignIn ? <AuthForm /> : <PairDisplayScreen onSignInInstead={() => setWantsPersonSignIn(true)} />
  if (display === undefined) return <div className="kid-kiosk" />

  // A tablet is for its kid, whatever the address says.
  if (isDisplay) {
    if (!display) return <div className="kid-kiosk"><p className="kk-empty">This tablet is not paired any more. A grown-up can pair it again in Settings → Displays.</p></div>
    if (!display.familyMemberId) return <Navigate to="/wall-v2" replace />
    return <KidKioskLive memberId={display.familyMemberId} viaDisplay />
  }
  if (!params.memberId) return <Navigate to="/settings" replace />
  return <KidKioskLive memberId={params.memberId} viaDisplay={false} />
}

function KidKioskLive({ memberId, viaDisplay }: { memberId: string; viaDisplay: boolean }) {
  // A kid's own tablet: the "Only on their own tablet" routines too (the
  // day model shows them only to the people they are for).
  const wall = useWallData({ ownTablet: true })
  const { history } = useMemberInstanceHistory()
  const { markDone, undoDone } = useActionableInstances()
  const now = useNow()
  const navigate = useNavigate()
  // Leaving kid mode (a grown-up holds the clock): a tablet unpairs itself and
  // shows the pairing screen, where "Sign in instead" is one tap away.
  const exit = useMemo(() => (viaDisplay
    ? { note: 'This unpairs the tablet and goes to the sign-in screen. Pair it again any time in Settings → Displays.', onExit: async () => { await leaveDisplay(); window.location.replace('/kid') } }
    : { note: 'Back to Symphony.', onExit: () => navigate('/settings') }), [viaDisplay, navigate])
  const [ticks, setTicks] = useState<Map<string, boolean>>(new Map())
  useEffect(() => { setTicks(new Map()) }, [history, wall.days, wall.homeworkTasks])

  const member = wall.familyMembers.find((m) => m.id === memberId) ?? null
  // The model reads the day; recompute it each minute, not each second.
  const minute = Math.floor(now.getTime() / 60_000)
  const model = useMemo(() => {
    if (!member) return null
    const clock = new Date(minute * 60_000)
    const today = wall.days.find((d) => d.isToday) ?? wall.days[0]
    return buildMemberDayModel({
      member, date: clock, now: clock, routines: wall.routines,
      todayItems: today?.items ?? groupByDaySection([]),
      members: wall.familyMembers, neededTasks: wall.neededTasks, homeworkTasks: wall.homeworkTasks, history,
    })
  }, [member, minute, wall.days, wall.routines, wall.familyMembers, wall.neededTasks, wall.homeworkTasks, history])
  // This morning's "Dry or wet?" answer, kept day by day in kid_nights.
  const today = localYmd(new Date(minute * 60_000))
  const night = useKidNight(memberId, today)
  const everything = useMemo(() => (model && member ? buildKidRoutines(withTicks(model, ticks), member.id, new Date(minute * 60_000), { nightMark: night.mark }) : null), [model, member, ticks, minute, night.mark])

  // The day a grown-up started, if there is one: read every 20 seconds, so a
  // change on a phone reaches the tablet while they are still talking about it.
  const { days } = useKidDays(memberId, today, 1, 20_000)
  const { deals, refetch: refetchDeals } = useKidDeals(memberId, today, 1, 20_000)
  const day = useMemo(() => {
    const plan = days.find((d) => d.day === today && d.blocks.length > 0) ?? null
    const credits = dealCredits(deals)
    const minutes = minutesFor(today, days, credits)
    const shown = tabletDeals(deals, today)
    return plan || minutes > 0 || shown.length > 0 ? { plan, today: minutes, tomorrow: minutesFor(addDays(today, 1), days, credits), deals: shown } : null
  }, [days, deals, today])
  // Read again either way: agreed shows at once, and a changed deal shows its new words.
  const onAgree = useCallback(async (d: KidDeal) => { const ok = await agreeKidDeal(d); await refetchDeals(); return ok }, [refetchDeals])

  // Private steps (pee, pull-ups, the pee alarm) stay out of sight during the
  // day and when guests may be here.
  const todayItems = useMemo(() => Object.values((wall.days.find((d) => d.isToday) ?? wall.days[0])?.items ?? {}).flat(), [wall.days])
  const { guests, choose } = useGuestHiding(memberId, todayItems, now)
  const hidden = guests || !isPrivateTime(now)
  const routines = useMemo(() => (everything && hidden ? withoutPrivateSteps(everything) : everything), [everything, hidden])
  const privacy = useMemo(() => (everything && hasPrivateSteps(everything) ? { guests, choose } : null), [everything, guests, choose])

  // A step and its twins (a checklist step and the same step in go-to-sleep)
  // are ticked together, so the two lists always agree.
  const onToggle = useCallback((stop: KidStep, done: boolean) => {
    const rows: KidRow[] = [stop.row, ...stop.twins]
    setTicks((m) => {
      const next = new Map(m)
      for (const r of rows) next.set(`${r.entityType}:${r.id}`, done)
      return next
    })
    void (async () => {
      const today = new Date()
      let tasks = false
      for (const row of rows) {
        if (row.entityType === 'routine') {
          await (done ? markDone('routine', row.id, today) : undoDone('routine', row.id, today))
        } else if (viaDisplay) {
          await displaySetTaskDone(row.id, done)
          tasks = true
        } else {
          await supabase.from('tasks').update({ completed: done, completed_at: done ? new Date().toISOString() : null }).eq('id', row.id)
          tasks = true
        }
      }
      if (tasks) await wall.refetch()
    })()
  }, [markDone, undoDone, viaDisplay, wall])

  // "Dry or wet?": the answer goes to kid_nights (the day-by-day record),
  // and the step itself is checked off (or back on) like any other.
  const setNight = night.set
  const onNight = useCallback((stop: KidStep, mark: NightMark | null) => {
    const rows = [stop.row, ...stop.twins].filter((r) => r.entityType === 'routine')
    setTicks((m) => {
      const next = new Map(m)
      for (const r of rows) next.set(`routine:${r.id}`, mark != null)
      return next
    })
    void (async () => {
      await setNight(mark)
      const day = new Date()
      for (const row of rows) await (mark ? markDone('routine', row.id, day) : undoDone('routine', row.id, day))
    })()
  }, [setNight, markDone, undoDone])

  // The kid's own room lights, when a grown-up has given this tablet some.
  const [lightsOpen, setLightsOpen] = useState(false)
  const room = useKidRoomLights(memberId, viaDisplay, lightsOpen)
  const lights = useMemo(() => (room ? { room, onOpenChange: setLightsOpen } : null), [room])

  if (!member || !routines) {
    return <div className="kid-kiosk"><p className="kk-empty">{wall.loading ? 'Getting the day ready…' : 'This kid isn’t in the household’s people. A grown-up can check Settings → Displays.'}</p></div>
  }
  return (
    <KidPanelView
      member={{ id: member.id, name: member.name, color: member.color }}
      routines={routines}
      day={day}
      onAgree={onAgree}
      now={now}
      onToggle={onToggle}
      onNight={onNight}
      exit={exit}
      lights={lights}
      privacy={privacy}
    />
  )
}
