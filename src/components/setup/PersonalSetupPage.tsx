import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Check, Lock } from 'lucide-react'
import { useGoogleCalendar } from '@/hooks/useGoogleCalendar'
import { useFamilyMembers } from '@/hooks/useFamilyMembers'
import { useAssigneeFilter } from '@/hooks/useAssigneeFilter'
import {
  clearPreps, emptySetup, finishSetupRequest, firstGap, peopleFor, leaveForCalendar, loadAlready, loadPersonalSetup, partStates, savePersonalSetup,
  PARTS, TONES, type AboutKey, type Already, type Part, type PersonalSetup,
} from '@/lib/personalSetup'
import '@/styles/onboarding.css'
import '@/styles/personal-setup.css'

export const PART_NAMES: Record<Part, string> = { about: 'About you', calendar: 'Your calendar', today: 'Your Today page', prep: 'Your day, prepared' }
const QUESTIONS: { key: AboutKey; ask: string; hint: string }[] = [
  { key: 'work', ask: 'How does your work week go?', hint: 'Which days, what hours, and when you’re on call.' },
  { key: 'family', ask: 'Which family things usually land on you?', hint: 'Mornings, appointments, a pickup day, birthdays…' },
  { key: 'carry', ask: 'What would you love to stop keeping in your head?', hint: 'Anything you’re always the one to remember.' },
  { key: 'protect', ask: 'What should Symphony protect?', hint: 'Time for yourself, an evening off after call, exercise, sleep.' },
]

export interface PersonalSetupViewProps {
  setup: PersonalSetup
  has: Already
  part: Part | 'overview'
  busy?: boolean
  error?: string | null
  onPart: (p: Part | 'overview') => void
  /** Saves, then moves on. Throws nothing: the page shows what went wrong. */
  onSave: (next: PersonalSetup, from: Part) => void
  onConnect: () => void
  onDone: () => void
}

/** The page itself, with no reads of its own: the preview uses it too. */
export function PersonalSetupView({ setup, has, part, busy = false, error, onPart, onSave, onConnect, onDone }: PersonalSetupViewProps) {
  const [draft, setDraft] = useState(setup)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { setDraft(setup) }, [setup])
  useEffect(() => { heading.current?.focus(); window.scrollTo?.(0, 0) }, [part])
  const states = partStates(setup, has)
  const gap = firstGap(states)
  const filled = PARTS.filter((p) => states[p] === 'filled').length
  const about = (key: AboutKey, value: string) => setDraft((d) => ({ ...d, about: { ...d.about, [key]: value } }))
  const save = (p: Part, step: 'done' | 'later', change: Partial<PersonalSetup> = {}) =>
    onSave({ ...(step === 'later' ? setup : draft), ...change, steps: { ...setup.steps, [p]: step } }, p)
  const later = (p: Part) => <button type="button" className="onboarding-link" disabled={busy} onClick={() => save(p, 'later')}>Not now</button>
  const choice = (on: boolean, title: string, hint: string, pick: () => void) =>
    <button type="button" aria-pressed={on} disabled={busy} onClick={pick}>{title}<span>{hint}</span></button>

  return <main className="onboarding-page ps">
    <div className="onboarding-wrap">
      <header className="onboarding-header"><span className="onboarding-brand"><img src="/symphony-logo.png" alt="" />Symphony</span><span>{part === 'overview' ? 'Your setup' : `${PARTS.indexOf(part) + 1} of ${PARTS.length}`}</span></header>
      <section className="onboarding-content" aria-busy={busy}>
        <h1 ref={heading} tabIndex={-1}>{part === 'overview' ? (filled === PARTS.length ? 'Symphony is set up for you' : 'Make Symphony yours') : PART_NAMES[part]}</h1>
        {error && <div role="alert" className="onboarding-error">{error}</div>}

        {part === 'overview' && <>
          <p>{gap ? 'Four short parts, about three minutes. Skip anything, and stop whenever you like.' : 'Change any of this whenever life does.'}</p>
          <p className="ps-private"><Lock size={18} aria-hidden="true" /><span>Your answers are private to your account. Symphony doesn’t show them to anyone else at home, including whoever asked you to do this.</span></p>
          <ul className="ps-parts">{PARTS.map((p) => <li key={p}>
            <button type="button" onClick={() => onPart(p)} disabled={busy}>
              <span className={`ps-mark is-${states[p]}`} aria-hidden="true">{states[p] === 'filled' && <Check size={16} />}</span>
              <span className="ps-name"><b>{PART_NAMES[p]}</b><span>{summary(p, setup, has)}</span></span>
              <span className="ps-go">{states[p] === 'filled' ? 'Change' : 'Add'}</span>
            </button>
          </li>)}</ul>
          <div className="ps-actions">
            {gap && <button type="button" className="btn-primary" disabled={busy} onClick={() => onPart(gap)}>{filled || Object.keys(setup.steps).length ? 'Fill in what’s missing' : 'Start'} <ArrowRight size={16} aria-hidden="true" /></button>}
            <button type="button" className={gap ? 'onboarding-link' : 'btn-primary'} disabled={busy} onClick={onDone}>{gap ? 'Go to Today' : 'Open Today'}</button>
          </div>
        </>}

        {part === 'about' && <form onSubmit={(e) => { e.preventDefault(); save('about', 'done') }}>
          <p>A few words each is plenty. Please leave out anything confidential from work, such as patients’ names.</p>
          <label className="ps-q"><b>What should Symphony call you?</b><input value={draft.about.callMe ?? ''} maxLength={60} onChange={(e) => about('callMe', e.target.value)} autoComplete="given-name" /></label>
          {QUESTIONS.map((q) => <label className="ps-q" key={q.key}><b>{q.ask}</b><span id={`ps-${q.key}`}>{q.hint}</span>
            <textarea rows={2} maxLength={1200} aria-describedby={`ps-${q.key}`} value={draft.about[q.key] ?? ''} onChange={(e) => about(q.key, e.target.value)} /></label>)}
          <fieldset className="ps-q"><legend>How should Symphony talk to you?</legend>
            <div className="onboarding-choices ps-three">{TONES.map((t) => <div key={t.value}>{choice(draft.about.tone === t.value, t.label, t.hint, () => about('tone', draft.about.tone === t.value ? '' : t.value))}</div>)}</div>
          </fieldset>
          <div className="ps-actions"><button type="submit" className="btn-primary" disabled={busy}>Save and continue</button>{later('about')}</div>
        </form>}

        {part === 'calendar' && <>
          {has.calendar
            ? <p>Your calendar is connected, so your appointments are on your day.</p>
            : <><p>Connect your own Google calendar and your appointments and on-call days show up on your day. Until then, Symphony can’t see them.</p>
              <p>Others in the house don’t see your calendar through this. Google asks you to sign in, and it connects your calendar only, not your email.</p></>}
          <div className="ps-actions">
            {has.calendar
              ? <><button type="button" className="btn-primary" disabled={busy} onClick={() => save('calendar', 'done')}>Continue</button><a className="onboarding-link" href="/settings?tab=calendar">Choose which calendars</a></>
              : <><button type="button" className="btn-primary" disabled={busy} onClick={onConnect}>Connect Google Calendar</button>{later('calendar')}</>}
          </div>
        </>}

        {part === 'today' && <>
          <p>What should Today show when you open it? You can switch at the top of the page any time.</p>
          <div className="onboarding-choices">
            {choice(setup.todayView === 'mine', 'Just what’s mine', 'Your things, and anything nobody has taken yet.', () => save('today', 'done', { todayView: 'mine' }))}
            {choice(setup.todayView === 'everyone', 'The whole family', 'Everyone’s things, yours included.', () => save('today', 'done', { todayView: 'everyone' }))}
          </div>
          <div className="ps-actions">{later('today')}</div>
        </>}

        {part === 'prep' && <>
          {has.prepared ? <p>Your day is already being prepared, from your own notes.</p> : <>
            <p>Symphony can look over your day and put a short note at the top of Today: what matters, what clashes, what’s due.</p>
            <ul className="ps-facts"><li>It’s made the first time you open Today each day.</li><li>It reads your calendar, your tasks and what you wrote in About you.</li><li>It doesn’t read your email, and only you can see it.</li></ul></>}
          <div className="ps-actions">
            {has.prepared ? <button type="button" className="btn-primary" disabled={busy} onClick={() => save('prep', 'done')}>Continue</button>
              : setup.prepOn ? <><button type="button" className="btn-primary" disabled={busy} onClick={() => save('prep', 'done')}>Keep it on</button><button type="button" className="onboarding-link" disabled={busy} onClick={() => save('prep', 'later', { prepOn: false })}>Turn it off</button></>
                : <><button type="button" className="btn-primary" disabled={busy} onClick={() => save('prep', 'done', { prepOn: true })}>Yes, prepare my day</button>{later('prep')}</>}
          </div>
        </>}
      </section>
      {part !== 'overview' && <footer className="onboarding-footer"><button type="button" className="onboarding-link" disabled={busy} onClick={() => onPart('overview')}>Back to all four</button><span role="status">{busy ? 'Saving…' : ''}</span></footer>}
    </div>
  </main>
}

function summary(p: Part, s: PersonalSetup, has: Already): string {
  if (p === 'about') return has.notes ? 'Symphony reads your own notes' : s.about.work || s.about.family || s.about.carry || s.about.protect || 'Your week, and what to plan around'
  if (p === 'calendar') return has.calendar ? 'Connected' : 'Not connected'
  if (p === 'today') return s.todayView === 'mine' ? 'Opens on just what’s yours' : s.todayView === 'everyone' ? 'Opens on the whole family' : 'Just yours, or the whole family'
  return has.prepared ? 'Prepared from your notes' : s.prepOn ? 'On' : 'Off'
}

export function PersonalSetupPage({ userId }: { userId: string }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { isConnected, connect } = useGoogleCalendar()
  const { getCurrentUserMember, currentUserId } = useFamilyMembers()
  const [, setPeople] = useAssigneeFilter()
  const [setup, setSetup] = useState<PersonalSetup | null>(null)
  const [has, setHas] = useState({ notes: false, prepared: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const asked = params.get('part')
  const part = PARTS.find((p) => p === asked) ?? 'overview'
  const go = (p: Part | 'overview') => { setError(null); setParams(p === 'overview' ? {} : { part: p }) }

  useEffect(() => {
    let gone = false
    Promise.all([loadPersonalSetup(userId), loadAlready(userId)])
      .then(([s, h]) => { if (!gone) { setSetup(s); setHas(h); setError(null) } })
      .catch(() => { if (!gone) setError('Your setup didn’t load. Check your connection and try again.') })
    return () => { gone = true }
  }, [userId, attempt])

  async function save(next: PersonalSetup, from: Part) {
    if (busy || !setup) return
    setBusy(true); setError(null)
    try {
      const all = { ...has, calendar: isConnected }
      const whole = PARTS.every((p) => partStates(next, all)[p] !== 'missing')
      const row = { ...next, finishedAt: next.finishedAt ?? (whole ? new Date().toISOString() : null) }
      await savePersonalSetup(userId, row)
      if (setup.prepOn && !row.prepOn) await clearPreps(userId)
      if (whole) await finishSetupRequest(userId)
      if (from === 'today' && row.todayView) {
        const me = currentUserId ? getCurrentUserMember()?.id : undefined
        if (me) setPeople(peopleFor(row.todayView, me))
      }
      setSetup(row)
      // A first time through goes on to the next gap; a change comes back to the list.
      go(firstGap(partStates(row, all), from) ?? 'overview')
    } catch { setError('That didn’t save. What you wrote is still here; please try again.') } finally { setBusy(false) }
  }
  async function connectCalendar() {
    setBusy(true); setError(null); leaveForCalendar()
    try { await connect('google') } catch { setError('Google didn’t open. Please try again.') } finally { setBusy(false) }
  }

  if (!setup) return <main className="onboarding-page"><div className="onboarding-wrap">{error
    ? <section className="onboarding-content"><p role="alert">{error}</p><button type="button" className="btn-primary" onClick={() => setAttempt((n) => n + 1)}>Try again</button></section>
    : <p role="status">Opening your setup…</p>}</div></main>
  return <PersonalSetupView setup={setup ?? emptySetup()} has={{ ...has, calendar: isConnected }} part={part} busy={busy} error={error}
    onPart={go} onSave={(n, p) => void save(n, p)} onConnect={() => void connectCalendar()} onDone={() => navigate('/today')} />
}
