// /family/day — a kid's day for the grown-ups: talking it through (KidTalk),
// the plan (KidDayPlanner), deals
// (KidDeals) and what has happened (KidHistory). Which kid is in the address
// (?kid=), else the one opened last on this device; which part too (?view=).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { LoadingFallback } from '@/components/layout/LoadingFallback'
import { useFamilyMembers } from '@/hooks/useFamilyMembers'
import { useWeather } from '@/hooks/useWeather'
import { supabase } from '@/lib/supabase'
import { memberShape } from '@/lib/wall/memberPageModel'
import { localYmd } from '@/lib/kids/kidNights'
import { addDays, hhmm, minutesFor, type KidDayDraft, type KidMark } from '@/lib/kids/kidDay'
import { markKidHour, saveKidDay, useKidDays } from '@/lib/kids/useKidDay'
import { dealCredits, historyOf, isOverdue, patternsOf, type DealDraft, type DealOutcome, type KidDeal } from '@/lib/kids/kidDeals'
import { agreeKidDeal, closeKidDeal, removeKidDeal, saveKidDeal, saveKidNote, useKidDeals, useKidNotes } from '@/lib/kids/useKidDeals'
import { draftForModel, joinNote, saveTalk, type TalkDraft, type TalkTurn } from '@/lib/kids/kidTalk'
import { KidDayPlanner, type KidDayTalkTurn } from './KidDayPlanner'
import { DealOutcomes, KidDeals } from './KidDeals'
import { KidHistory } from './KidHistory'
import { KidTalk } from './KidTalk'

const LAST_KID = 'kid-day-last'
const VIEWS = [['talk', 'Talk'], ['day', 'Day'], ['deals', 'Deals'], ['history', 'History']] as const
/** What the page remembers and the history covers. */
const BACK = 60

/** Talk, plan, deals or history. */
export function KidDayViews({ view, onView }: { view: string; onView: (v: string) => void }) {
  return <div className="kd-views" role="group" aria-label="What to see">{VIEWS.map(([v, label]) => <button key={v} type="button" aria-pressed={view === v} onClick={() => onView(v)}>{label}</button>)}</div>
}

/** Deals from an earlier day that nobody has closed: asked first, in one tap. */
export function DealsDue({ deals, today, onClose }: { deals: KidDeal[]; today: string; onClose: (id: string, o: DealOutcome | null) => Promise<boolean> }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <>
      {deals.filter((d) => isOverdue(d, today)).map((d) => (
        <section key={d.id} className="kd-due" aria-label={`How did “${d.title}” go?`}>
          <p>How did <b>{d.title}</b> go?</p>
          <DealOutcomes deal={d} busy={busy} onPick={(o) => { setBusy(true); void onClose(d.id, o).catch(() => false).then((ok) => { setBusy(false); setFailed(!ok) }) }} />
        </section>
      ))}
      {failed && <p className="kd-problem" role="alert">That didn’t save. Check the connection and try again.</p>}
    </>
  )
}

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
  const { days, failed, loaded, refetch } = useKidDays(kid?.id ?? null, today, BACK, 30_000)
  const deals = useKidDeals(kid?.id ?? null, today, BACK, 30_000)
  const notes = useKidNotes(kid?.id ?? null, today, BACK, 60_000)
  const view = VIEWS.find(([v]) => v === params.get('view'))?.[0] ?? 'day'
  const go = (next: { kid?: string; view?: string }) => setParams((p) => { const q = new URLSearchParams(p); for (const [k, v] of Object.entries(next)) q.set(k, v); return q }, { replace: true })
  const credits = useMemo(() => dealCredits(deals.deals), [deals.deals])
  const history = useMemo(() => historyOf(days, deals.deals, notes.notes, today), [days, deals.deals, notes.notes, today])
  const patterns = useMemo(() => patternsOf(days, deals.deals), [days, deals.deals])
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

  const refetchDeals = deals.refetch, refetchNotes = notes.refetch
  const then = useCallback(async (ok: Promise<boolean>, refetch: () => Promise<void>) => { const went = await ok; await refetch(); return went }, [])
  const onCloseDeal = useCallback((id: string, o: DealOutcome | null) => then(closeKidDeal(id, o), refetchDeals), [then, refetchDeals])
  const onTalkDeal = useCallback(async (talk: KidDayTalkTurn[], d: DealDraft | null) => {
    const { data, error } = await supabase.functions.invoke('symphony-agent', { body: {
      mode: 'kid_deal', name: first, today, now: hhmm(new Date()), talk,
      deal: d && { title: d.title, promises: d.promises, always_ok: d.alwaysOk, worth: d.worth, when: d.day === addDays(today, 1) ? 'tomorrow' : 'today', minutes_for: d.earnsFor === d.day ? 'same_day' : 'day_after' },
    } })
    return error ? null : data
  }, [first, today])

  const { weather } = useWeather()
  const sky = weather ? `${weather.condition}, ${Math.round(weather.currentTemp)}°F now, high ${Math.round(weather.highTemp)}` : ''
  const saved = useMemo(() => ({ today, days, deals: deals.deals }), [today, days, deals.deals])
  const onAsk = useCallback(async (talk: TalkTurn[], d: TalkDraft) => {
    if (!kid) return null
    const { data, error } = await supabase.functions.invoke('symphony-agent', { body: {
      mode: 'kid_coach', kid: kid.id, today, now: hhmm(new Date()), weather: sky, draft: draftForModel(d, today), talk: talk.map(({ role, content, say }) => ({ role, content: say ? `${content} (Say: ${say})` : content })),
    } })
    return error ? null : data
  }, [kid, today, sky])
  const onSaveTalk = useCallback(async (d: TalkDraft) => {
    if (!kid) return d
    const left = await saveTalk(d, saved, {
      day: (ymd, draft, base) => saveKidDay(kid.id, kid.user_id, ymd, draft, base), deal: (x) => saveKidDeal(kid.id, kid.user_id, x), outcome: closeKidDeal,
      note: (text) => saveKidNote(kid.id, kid.user_id, today, joinNote(notes.notes[today] ?? '', text)),
    })
    await Promise.all([refetch(), refetchDeals(), refetchNotes()])
    return left
  }, [kid, saved, today, notes.notes, refetch, refetchDeals, refetchNotes])

  if (loading) return <LoadingFallback />
  return (
    <div className="kd-page">
      <h1>{first ? `${first}’s day` : 'A kid’s day'}</h1>
      {kids.length > 1 && (
        <div className="kd-days" role="group" aria-label="Whose day">
          {kids.map((k) => <button key={k.id} type="button" aria-pressed={k.id === kid?.id} onClick={() => go({ kid: k.id })}>{k.name.split(' ')[0]}</button>)}
        </div>
      )}
      {!kid && <p>There are no kids in this household yet. Add one in Settings.</p>}
      {kid && <KidDayViews view={view} onView={(v) => go({ view: v })} />}
      {kid && view === 'day' && <DealsDue deals={deals.deals} today={today} onClose={onCloseDeal} />}
      {kid && view === 'day' && failed && <p className="kd-problem" role="alert">Couldn’t reach the saved day just now. {loaded ? 'This may be out of date.' : <button type="button" onClick={() => void refetch()}>Try again</button>}</p>}
      {/* Kept while another part is open, so a draft isn't lost. */}
      {kid && loaded && deals.loaded && notes.loaded && <div hidden={view !== 'talk'}><KidTalk key={`t${kid.id}`} name={first} now={now} saved={saved} onAsk={onAsk} onSave={onSaveTalk} /></div>}
      {kid && loaded && (
        <div hidden={view !== 'day'}><KidDayPlanner
          key={`${kid.id}|${day}`} name={first} today={today} now={now} day={day} onDay={(d) => setAhead(d !== today)}
          saved={days.find((d) => d.day === day && d.blocks.length > 0) ?? null}
          last={days.find((d) => d.day < day && d.blocks.length > 0) ?? null}
          elsewhere={(ymd) => minutesFor(ymd, days.filter((d) => d.day !== day), credits)}
          onSave={onSave} onMark={onMark} onTalk={onTalk}
        /></div>
      )}
      {kid && view !== 'day' && (deals.failed || notes.failed) && <p className="kd-problem" role="alert">Couldn’t reach everything saved just now. {deals.loaded && notes.loaded ? 'This may be out of date.' : <button type="button" onClick={() => { void refetchDeals(); void refetchNotes() }}>Try again</button>}</p>}
      {kid && deals.loaded && (
        <div hidden={view !== 'deals'}><KidDeals
          key={kid.id} name={first} today={today} deals={deals.deals} onClose={onCloseDeal} onTalk={onTalkDeal}
          onSave={(d) => then(saveKidDeal(kid.id, kid.user_id, d), refetchDeals)} onAgree={(d) => then(agreeKidDeal(d), refetchDeals)} onRemove={(id) => then(removeKidDeal(id), refetchDeals)}
        /></div>
      )}
      {kid && view === 'history' && loaded && deals.loaded && notes.loaded && (
        <KidHistory key={`h${kid.id}`} name={first} today={today} history={history} patterns={patterns} onNote={(d, text) => then(saveKidNote(kid.id, kid.user_id, d, text), refetchNotes)} />
      )}
    </div>
  )
}
