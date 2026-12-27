import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUp, MessagesSquare, X } from 'lucide-react'
import { minute, suggestion, type Block, type Turn } from '../../../../supabase/functions/_shared/weekDraft'
import { findPlanner, planWeek, prepareDevice, type Provider, type Setup } from '@/lib/week/planProvider'
import { backgroundArt } from '@/components/place/panoramas'
import { useSceneryPreferences } from '@/hooks/useSceneryPreferences'
import { eventDays } from '@/lib/week/journalSpread'
import { conflict, schedule, timeLabel, type Span } from '@/lib/week/askWeek'
import type { JournalDay } from '@/lib/week/journalDays'
import type { Task } from '@/types/task'
import { localYmd } from '@/lib/cadence/config'
import './week-conversation.css'

export interface WeekConversationProps {
  owner: string
  storageKey: string
  days: JournalDay[]
  tasks: Task[]
  spans: Span[]
  status: string
  onSave: (block: Block, id: string) => Promise<boolean>
  onSelect: (id: string) => void
}
interface Draft {
  turns: Turn[]
  blocks: Block[]
  fixed: string[]
}
const keyOf = (b: Block) => JSON.stringify([b.date, b.start, b.minutes, b.title, b.context])
const empty = (): Draft => ({ turns: [], blocks: [], fixed: [] })
function recall(key: string, dates: string[]): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    const valid = suggestion({ reply: 'restore', blocks: saved?.blocks }, dates)
    if (
      valid &&
      Array.isArray(saved.turns) &&
      saved.turns.every(
        (t: Turn) => (t.role === 'assistant' || t.role === 'user') && typeof t.text === 'string',
      )
    ) {
      return {
        blocks: valid.blocks,
        fixed: valid.blocks.map(keyOf).filter((k) => Array.isArray(saved.fixed) && saved.fixed.includes(k)),
        turns: saved.turns.slice(-14),
      }
    }
  } catch {
    /* A browser can deny storage. */
  }
  return empty()
}
const spanText = (b: Block) => timeLabel(minute(b.start)) + ' – ' + timeLabel(minute(b.start) + b.minutes)
const dayText = (d: Date) =>
  d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
function duration(n: number) {
  return [Math.floor(n / 60) ? Math.floor(n / 60) + ' h' : '', n % 60 ? (n % 60) + ' min' : '']
    .filter(Boolean)
    .join(' ')
}
function position(start: number, end: number) {
  const x = (value: number) => Math.max(0, Math.min(100, (100 * (value - 360)) / 960))
  return { left: x(start) + '%', width: x(end) - x(start) + '%' }
}

/** Mounted with a key per user, filters and date range. There is no assistant on the wall. */
export function WeekConversation({
  owner,
  storageKey,
  days,
  tasks,
  spans,
  status,
  onSave,
  onSelect,
}: WeekConversationProps) {
  const { showScenery, sceneryBackground } = useSceneryPreferences()
  const art = backgroundArt(sceneryBackground)
  const [provider, setProvider] = useState<Provider | null>(null)
  const [checking, setChecking] = useState(false)
  const [setup, setSetup] = useState<Setup>()
  const [progress, setProgress] = useState<number>()
  const targets = useRef(new Map<string, HTMLElement>())
  const dates = days.map((d) => d.key)
  const [draft, setDraft] = useState(empty)
  const [before, setBefore] = useState<Draft>()
  const [text, setText] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState<'asking' | 'saving'>()
  const [remember, setRemember] = useState(false)
  const [temporary, setTemporary] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const controller = useRef<AbortController | null>(null)
  const saving = useRef(false)
  const ids = useRef(new WeakMap<Block, string>())
  const { visible, busy: booked } = schedule(days, tasks, spans, status)
  useEffect(() => () => controller.current?.abort(), [])
  function change(next: Draft, canUndo = true) {
    setBefore(canUndo ? draft : undefined)
    setDraft(next)
    try {
      if (next.turns.length || next.blocks.length) sessionStorage.setItem(storageKey, JSON.stringify(next))
      else sessionStorage.removeItem(storageKey)
      setTemporary(false)
    } catch {
      setTemporary(true)
    }
  }
  async function connect(prepare = false) {
    if (controller.current || provider || (prepare && !setup)) return
    const req = new AbortController()
    controller.current = req
    const timeout = setTimeout(() => req.abort(), prepare ? 15 * 60_000 : 12000)
    setChecking(true)
    setSetup(undefined)
    setProgress(prepare ? 0 : undefined)
    setMessage('')
    try {
      const next = prepare
        ? await prepareDevice(owner, req.signal, setProgress)
        : await findPlanner(owner, req.signal, (state) => {
            req.signal.throwIfAborted()
            setSetup(state)
            setMessage(
              state === 'downloadable'
                ? 'Your browser can run AI here. Setup may download several GB. Use Wi-Fi. Your week stays on this device.'
                : 'Your browser is downloading on-device AI. You can follow its progress here.',
            )
          })
      req.signal.throwIfAborted()
      if (next) {
        setDraft(recall(storageKey, dates))
        setProvider(next)
        input.current?.focus()
      }
    } catch (e) {
      setMessage(
        req.signal.aborted
          ? 'The connection timed out. Check your network and retry.'
          : e instanceof Error && e.name === 'Error'
            ? e.message
            : prepare
              ? 'Your browser couldn’t finish setup. Check free space and Wi-Fi, then retry. No calendar details were sent.'
              : 'Couldn’t connect to the planner. Please retry.',
      )
    } finally {
      clearTimeout(timeout)
      controller.current = null
      setChecking(false)
    }
  }
  async function ask() {
    if (!provider || !text.trim() || controller.current || saving.current) return
    const request = new AbortController()
    controller.current = request
    const timer = setTimeout(() => request.abort(), 65000)
    setMessage('')
    setBusy('asking')
    const messages: Turn[] = [...draft.turns.slice(-14), { role: 'user', text: text.trim() }]
    try {
      const fixed = draft.blocks.filter((b) => draft.fixed.includes(keyOf(b)))
      const result = await planWeek(
        provider,
        owner,
        {
          dates,
          visible: [
            ...fixed.map((b) => 'PROTECTED ' + b.date + ' ' + spanText(b) + ' ' + b.title),
            ...visible,
          ].slice(0, 180),
          draft: draft.blocks.filter((b) => !fixed.includes(b)),
          messages,
          useMemory: remember,
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          now: localYmd(new Date()) + ' ' + new Date().toTimeString().slice(0, 5),
        },
        request.signal,
      )
      if (request.signal.aborted) return
      const blocks = [...fixed, ...result.blocks.filter((b) => !draft.fixed.includes(keyOf(b)))]
      if (blocks.length > 24) throw new Error('Try fewer changes at once. Your earlier draft is intact.')
      const omitted = draft.blocks.filter((old) => !blocks.some((b) => keyOf(b) === keyOf(old)))
      if (omitted.length)
        setMessage(
          'Moved or removed from the draft: ' +
            omitted.map((b) => b.title + ' (' + b.date + ' ' + b.start + ')').join(', ') +
            '.',
        )
      change({
        turns: [...messages.slice(-13), { role: 'assistant', text: result.reply }],
        blocks,
        fixed: draft.fixed,
      })
      setText('')
    } catch (e) {
      setMessage(
        request.signal.aborted
          ? 'That took too long. Your draft is unchanged.'
          : e instanceof Error && !(e instanceof TypeError)
            ? e.message
            : 'Couldn’t reach the planner. Your words are still here.',
      )
    } finally {
      clearTimeout(timer)
      controller.current = null
      setBusy(undefined)
    }
  }
  function remove(b: Block, saved = false) {
    change(
      {
        ...draft,
        blocks: draft.blocks.filter((x) => x !== b),
        fixed: draft.fixed.filter((k) => k !== keyOf(b)),
      },
      !saved,
    )
    setMessage(saved ? 'Saved as a private task. Your calendar hasn’t changed.' : 'Removed from the draft.')
  }
  async function save(b: Block) {
    if (!provider || controller.current || saving.current || b.question) return
    const reason = conflict(b, draft.blocks, booked, new Date())
    if (reason) {
      setMessage(reason)
      return
    }
    saving.current = true
    setBusy('saving')
    setMessage('')
    try {
      const id = ids.current.get(b) ?? crypto.randomUUID()
      ids.current.set(b, id)
      if (await onSave(b, id)) {
        remove(b, true)
        return
      }
      setMessage('Couldn’t confirm the save. Check the week before retrying.')
    } catch {
      setMessage('Couldn’t confirm the save. Check the week before retrying.')
    } finally {
      saving.current = false
      setBusy(undefined)
    }
  }
  const last = draft.turns.at(-1)
  const now = new Date()
  const proposedDays = days.filter((d) => draft.blocks.some((b) => b.date === d.key))
  const count = draft.blocks.length
  return (
    <>
      <button
        type="button"
        className="sw-launch"
        onClick={() => {
          dialog.current?.showModal()
          void connect()
        }}
      >
        <MessagesSquare size={18} aria-hidden />
        {count ? 'Review week draft (' + count + ')' : 'Plan my week with AI'}
      </button>
      {createPortal(
        <dialog ref={dialog} aria-label="Plan my week with AI" className="sw-dialog">
          <div className="sw-head">
            {showScenery && <img src={art.headingSrc ?? art.src} alt="" />}
            <h2>
              {dayText(days[0].date)}
              {days.length > 1 && ' – ' + dayText(days[days.length - 1].date)}
            </h2>
            <button type="button" aria-label="Close week planner" onClick={() => dialog.current?.close()}>
              <X size={20} />
            </button>
          </div>
          <div className="sw-body">
            <section aria-label="Draft conversation" className="sw-chat">
              <strong className="sw-label">
                {provider ? 'Planning with ' + provider : 'Private week draft'}
              </strong>
              {last ? (
                <>
                  <details>
                    <summary>Conversation</summary>
                    {draft.turns.slice(0, -1).map((m, i) => (
                      <p key={i}>
                        <b>{m.role === 'user' ? 'You' : 'Symphony'}</b> {m.text}
                      </p>
                    ))}
                  </details>
                  <p aria-live="polite" className="sw-response">
                    {last.text}
                  </p>
                </>
              ) : (
                <>
                  <h3>What matters this week?</h3>
                  <p>
                    Tell me what needs to fit and what to keep open. I’ll suggest times around what’s here.
                  </p>
                </>
              )}
              {!!proposedDays.length && (
                <nav aria-label="Jump to a suggestion" className="sw-jump">
                  {proposedDays.map((d) => (
                    <button
                      key={d.key}
                      onClick={() => {
                        const target = targets.current.get(d.key)
                        target?.focus({ preventScroll: true })
                        target?.scrollIntoView({ block: 'start' })
                      }}
                    >
                      {d.date.toLocaleDateString('en-US', { weekday: 'short' })}
                    </button>
                  ))}
                </nav>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void ask()
                }}
              >
                <textarea
                  aria-label="Tell Symphony about your week"
                  maxLength={2400}
                  ref={input}
                  disabled={!!busy}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      void ask()
                    }
                  }}
                  placeholder={
                    last
                      ? 'What should change?'
                      : 'I need two quiet hours to write. Keep the afternoons for the kids.'
                  }
                />
                <button
                  type="submit"
                  aria-label="Send to planner"
                  disabled={!!busy || !provider || !text.trim()}
                >
                  <ArrowUp size={20} />
                </button>
              </form>
              <div role="status">
                {checking
                  ? progress === undefined
                    ? 'Checking AI availability…'
                    : progress === 100
                      ? 'Finishing on-device setup…'
                      : 'Preparing on-device AI… ' + progress + '%'
                  : busy === 'asking'
                    ? 'Reading your week…'
                    : busy === 'saving'
                      ? 'Saving…'
                      : message}
              </div>
              {!checking && setup && (
                <button type="button" className="sw-launch" onClick={() => void connect(true)}>
                  {setup === 'downloadable' ? 'Set up on-device AI' : 'Show download progress'}
                </button>
              )}
              {!checking && !provider && message && (
                <button type="button" className={setup ? undefined : 'sw-launch'} onClick={() => void connect()}>
                  Retry connection
                </button>
              )}
              {provider === 'Claude' && (
                <label>
                  <input
                    type="checkbox"
                    checked={remember}
                    disabled={!!busy}
                    onChange={(e) => setRemember(e.target.checked)}
                  />{' '}
                  Include “What Symphony knows”
                </label>
              )}
              <small>
                {provider === 'Claude'
                  ? 'Claude receives visible titles, times and this chat when you send.'
                  : provider
                    ? 'The AI reads your visible week on this device.'
                    : 'Only you can approve a new task.'}{' '}
                {temporary ? 'Storage unavailable. Keep this page open.' : 'Draft stays in this tab.'}
              </small>
              <div className="sw-actions">
                {before && (
                  <button
                    disabled={!!busy}
                    onClick={() => {
                      change(before, false)
                      setMessage('Draft restored.')
                    }}
                  >
                    Undo draft change
                  </button>
                )}
                {last && (
                  <button
                    disabled={!!busy}
                    onClick={() => {
                      change(empty())
                      setText('')
                      setRemember(false)
                      setMessage('Draft cleared.')
                    }}
                  >
                    Clear draft
                  </button>
                )}
              </div>
            </section>
            <section className="sw-days" aria-label="Week preview">
              <strong className="sw-label">
                {count
                  ? count + ' proposed · ' + duration(draft.blocks.reduce((n, b) => n + b.minutes, 0))
                  : 'On your week'}
              </strong>
              <small>{status} A blank space may still be busy.</small>
              <div className="sw-key">
                <span>On the calendar or list</span>
                <span>Proposed</span>
                <span>Check first</span>
              </div>
              <div className="sw-timekey" aria-hidden="true">
                <span>6 am</span>
                <span>10</span>
                <span>2 pm</span>
                <span>6</span>
                <span>10 pm</span>
              </div>
              {days.map((d) => {
                const rows = booked.filter((x) => x.date === d.key)
                const suggestions = draft.blocks
                  .filter((b) => b.date === d.key)
                  .sort((a, b) => a.start.localeCompare(b.start))
                const notes = [
                  ...d.notes.map((e) => e.title),
                  ...spans
                    .filter(
                      (s) => s.from <= d.key && d.key <= s.to && (!s.event || eventDays(s.event)?.allDay),
                    )
                    .map((s) => s.title),
                  ...d.entries
                    .filter((e) => !e.completed && !e.time && (e.kind !== 'routine' || e.onWeek))
                    .map((e) => e.title),
                ]
                return (
                  <section
                    key={d.key}
                    className="sw-day"
                    tabIndex={-1}
                    ref={(el) => {
                      if (el) targets.current.set(d.key, el)
                      else targets.current.delete(d.key)
                    }}
                  >
                    <h4>{dayText(d.date)}</h4>
                    <div>
                      <div className="sw-strip" aria-hidden="true">
                        {rows.map((r, i) => (
                          <i key={i} style={position(r.start, r.end)} />
                        ))}
                        {suggestions.map((b, i) => (
                          <i
                            key={i}
                            className={
                              b.question || conflict(b, draft.blocks, booked, now) ? 'check' : 'proposed'
                            }
                            style={position(minute(b.start), minute(b.start) + b.minutes)}
                          />
                        ))}
                      </div>
                      {notes.length > 0 && <p>{notes.join(' · ')}</p>}
                      {rows.map((r, i) => (
                        <p key={i}>
                          {timeLabel(r.start)} – {timeLabel(r.end)} · {r.title}
                        </p>
                      ))}
                      {!notes.length && !rows.length && !suggestions.length && (
                        <small>No entries shown</small>
                      )}
                      {suggestions.map((b, i) => {
                        const clash = conflict(b, draft.blocks, booked, now)
                        const pinned = draft.fixed.includes(keyOf(b))
                        const existing = tasks.find((t) => !t.completed && sameTitle(t.title, b.title))
                        return (
                          <article key={i} className="sw-block" data-check={!!(clash || b.question)}>
                            {pinned && <strong className="sw-label">Time protected</strong>}
                            <b>{b.title}</b>
                            <p>
                              {spanText(b)} · {b.context}
                            </p>
                            {clash && <p className="sw-warning">{clash}</p>}
                            {b.question && <p className="sw-warning">{b.question}</p>}
                            <div className="sw-actions">
                              {existing ? (
                                <button
                                  disabled={!!busy}
                                  onClick={() => {
                                    dialog.current?.close()
                                    onSelect('task-' + existing.id)
                                  }}
                                >
                                  Open existing task
                                </button>
                              ) : clash || b.question ? (
                                <button
                                  disabled={!!busy}
                                  onClick={() => {
                                    setText((current) => current || b.title + ' — ')
                                    input.current?.focus()
                                  }}
                                >
                                  Revise
                                </button>
                              ) : (
                                <button disabled={!!busy || !provider} onClick={() => void save(b)}>
                                  Save private task
                                </button>
                              )}
                              {((!clash && !b.question) || pinned) && (
                                <button
                                  disabled={!!busy}
                                  onClick={() => {
                                    change({
                                      ...draft,
                                      fixed: pinned
                                        ? draft.fixed.filter((k) => k !== keyOf(b))
                                        : [...draft.fixed, keyOf(b)],
                                    })
                                    setMessage(
                                      pinned
                                        ? 'The planner can move this again.'
                                        : 'This time will stay put as we plan. Nothing has been saved.',
                                    )
                                  }}
                                >
                                  {pinned ? 'Allow moves' : 'Protect time'}
                                </button>
                              )}
                              {!pinned && (
                                <button disabled={!!busy} onClick={() => remove(b)}>
                                  Dismiss
                                </button>
                              )}
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  </section>
                )
              })}
            </section>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  )
}
