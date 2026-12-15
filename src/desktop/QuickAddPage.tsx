// ⌃⌥Space from any app: Symphony's Quick Add, on its own, over whatever you
// were doing (Scott, 2026-12-15: the whole app used to come up behind it). A
// transparent window the shell keeps alive, hidden, between uses. The main
// window does the saving and says where each thing went (quickAddLink.ts).
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Search, TriangleAlert } from 'lucide-react'
import { QuickCapture } from '@/components/layout/QuickCapture'
import { useAuth } from '@/hooks/useAuth'
import { useBuildAutoReload } from '@/hooks/useBuildAutoReload'
import { screenshotUnderWay } from '@/lib/desktop'
import { insertInboxTask } from './captureInsert'
import { ANSWER_WITHIN_MS, hear, say, type QuickAddKind, type QuickAddNames, type QuickAddSaid } from './quickAddLink'

const NO_NAMES: QuickAddNames = { projects: [], contacts: [], familyMembers: [], calendars: {} }
/** Confirmation buttons that take you into Symphony; the rest act in place. */
const leavesTheBox = (label: string) => /^(Go to|View)/.test(label)

export function QuickAddPage() {
  const { user, loading } = useAuth()
  const [open, setOpen] = useState(false)
  const [names, setNames] = useState(NO_NAMES)
  const [said, setSaid] = useState<QuickAddSaid | null>(null)
  const waiting = useRef(new Map<string, { got: () => void; done: (ok: boolean) => void }>())

  // Hidden for days at a time, so it has to pick up new versions by itself,
  // but never while you are typing in it.
  useBuildAutoReload(!open)

  useEffect(() => {
    document.documentElement.classList.add('capture-window')
    return () => document.documentElement.classList.remove('capture-window')
  }, [])

  const close = useCallback(() => { setOpen(false); say('quickadd:close', null) }, [])
  const goToMain = useCallback((go: Parameters<typeof say<'quickadd:go'>>[1]) => {
    say('quickadd:go', go)
    setOpen(false)
    say('quickadd:open-main', null)
  }, [])

  useEffect(() => {
    const off = [
      hear('quickadd:shown', () => { setSaid(null); setOpen(true); say('quickadd:hello', null) }),
      hear('quickadd:names', setNames),
      hear('quickadd:got', ({ id }) => waiting.current.get(id)?.got()),
      hear('quickadd:done', ({ id, ok }) => waiting.current.get(id)?.done(ok)),
      hear('quickadd:said', setSaid),
    ]
    say('quickadd:hello', null)
    return () => off.forEach((un) => un())
  }, [])

  // Click away with nothing typed and it goes, like Spotlight. Anything begun
  // (words, a picture, the camera) stays until you finish or press Esc.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const away = () => {
      timer = setTimeout(() => {
        if (document.hasFocus() || screenshotUnderWay() || document.querySelector('[data-quick-busy]')) return
        if (document.querySelector('[data-quick-overlay]')) close()
      }, 250)
    }
    window.addEventListener('blur', away)
    return () => { clearTimeout(timer); window.removeEventListener('blur', away) }
  }, [close])

  /** Ask the main window to save. Null means it never answered. */
  const ask = useCallback((kind: QuickAddKind, args: unknown[]) => new Promise<boolean | null>((resolve) => {
    const id = crypto.randomUUID()
    const finish = (ok: boolean | null) => { clearTimeout(timer); waiting.current.delete(id); resolve(ok) }
    const timer = setTimeout(() => finish(null), ANSWER_WITHIN_MS)
    waiting.current.set(id, { got: () => clearTimeout(timer), done: finish })
    setSaid(null)
    say('quickadd:do', { id, at: Date.now(), kind, args })
  }), [])

  /** Save through the main window; if it's asleep, put the words in the Inbox. */
  const save = useCallback(async (kind: 'add' | 'rich' | 'note', args: unknown[], words: string) => {
    const ok = await ask(kind, args)
    if (ok === true) return
    if (ok === null && user && await insertInboxTask(user.id, words)) {
      setSaid({ message: 'Symphony was slow to answer, so this went to your Inbox as typed', type: 'warning', actions: [] })
    } else {
      setSaid((now) => now ?? { message: `Not saved: “${words}”. Please try again.`, type: 'error', actions: [] })
    }
  }, [ask, user])

  if (!user) {
    return open && !loading ? (
      <div data-quick-overlay className="flex h-screen items-center justify-center" onClick={close}>
        <button type="button" autoFocus onKeyDown={(e) => { if (e.key === 'Escape') close() }}
          onClick={(e) => { e.stopPropagation(); setOpen(false); say('quickadd:open-main', null) }}
          className="rounded-2xl bg-bg-elevated px-6 py-5 text-neutral-700 shadow-xl">
          Sign in to Symphony first. <span className="font-semibold text-primary-700">Open Symphony</span>
        </button>
      </div>
    ) : null
  }

  return (
    <QuickCapture
      isOpen={open}
      onClose={close}
      showFab={false}
      confirmsAfterWrite
      projects={names.projects}
      contacts={names.contacts}
      familyMembers={names.familyMembers}
      eventCalendarName={(context) => names.calendars[context ?? ''] ?? null}
      onAdd={(title) => void save('add', [title], title)}
      onAddRich={(data) => {
        const when = data.scheduledFor?.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(data.isAllDay ? {} : { hour: 'numeric', minute: '2-digit' }) })
        void save('rich', [data], when ? `${data.title} (${when})` : data.title)
      }}
      onAddNote={(data) => void save('note', [data], data.content)}
      onAddToScratchpad={async (text, kind) => (await ask('scratchpad', [text, kind])) === true}
      onAddCaptureEvents={async (...args) => (await ask('events', args)) === true}
      onAskSymphony={(text) => goToMain({ what: 'ask', text })}
      onPlanFromPaper={() => goToMain({ what: 'paper' })}
      onSchoolPaper={() => goToMain({ what: 'school' })}
      resultsSlot={(query) => (
        <button type="button" onClick={() => goToMain({ what: 'find', text: query })}
          className="flex w-full items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-600 hover:bg-neutral-100">
          <Search className="h-4 w-4 shrink-0 text-primary-600" aria-hidden />
          <span className="flex-1 truncate text-left">Find “{query}” in Symphony</span>
        </button>
      )}
      notice={said && (
        <div role={said.type === 'error' ? 'alert' : 'status'} data-testid="quick-add-said"
          className={`mt-4 rounded-xl border px-4 py-3 text-sm ${said.type === 'success' || said.type === 'info' ? 'border-primary-100 bg-primary-50 text-primary-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
          <p className="flex items-start gap-2">
            {said.type === 'success' || said.type === 'info'
              ? <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              : <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
            <span>{said.message}</span>
          </p>
          {said.actions.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2 pl-6">
              {said.actions.map((label, index) => (
                <button key={label} type="button"
                  onClick={() => (leavesTheBox(label) ? goToMain({ what: 'action', index }) : say('quickadd:go', { what: 'action', index }))}
                  className="rounded-lg border border-primary-200 bg-white px-2.5 py-1 text-xs font-medium text-primary-700 hover:bg-primary-50">
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    />
  )
}
