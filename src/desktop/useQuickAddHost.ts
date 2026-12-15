// The main window's half of the floating Quick Add (see quickAddLink.ts).
import { useEffect, useRef } from 'react'
import { isDesktopShell } from '@/lib/desktop'
import { ANSWER_WITHIN_MS, hear, reviveArgs, say, type QuickAddGo, type QuickAddKind, type QuickAddNames, type QuickAddSaid } from './quickAddLink'

type Action = { label: string; onClick: () => void }
export interface Said { message: string; type?: QuickAddSaid['type']; actions: Action[] }

interface HostOptions {
  names: QuickAddNames
  /** How each kind of thing is saved. Resolves false when it wasn't. */
  save: Record<QuickAddKind, (...args: never[]) => unknown>
  /** Symphony's latest confirmation, if one is up. A new object per message. */
  said: Said | null
  onGo: (go: Exclude<QuickAddGo, { what: 'action' }>) => void
}

/** Confirmations can follow the save by a render or two. */
const LISTEN_AFTER_MS = 1500

export function useQuickAddHost({ names, save, said, onGo }: HostOptions) {
  const latest = useRef({ names, save, onGo })
  useEffect(() => { latest.current = { names, save, onGo } })
  const listeningUntil = useRef(0)
  const actions = useRef<Action[]>([])

  const namesKey = JSON.stringify(names)
  useEffect(() => { if (isDesktopShell()) say('quickadd:names', latest.current.names) }, [namesKey])

  useEffect(() => {
    if (!isDesktopShell()) return
    const off = [
      hear('quickadd:hello', () => say('quickadd:names', latest.current.names)),
      hear('quickadd:do', async ({ id, at, kind, args }) => {
        // Too late: the box has already saved it to the Inbox itself.
        if (Date.now() - at > ANSWER_WITHIN_MS - 500) return
        say('quickadd:got', { id })
        listeningUntil.current = Infinity
        let ok = true
        try {
          ok = (await (latest.current.save[kind] as (...a: unknown[]) => unknown)(...reviveArgs(kind, args))) !== false
        } catch (e) {
          console.error('Quick Add could not save:', e)
          ok = false
        }
        listeningUntil.current = Date.now() + LISTEN_AFTER_MS
        say('quickadd:done', { id, ok })
      }),
      hear('quickadd:go', (go) => {
        if (go.what === 'action') actions.current[go.index]?.onClick()
        else latest.current.onGo(go)
      }),
    ]
    return () => off.forEach((un) => un())
  }, [])

  useEffect(() => {
    if (!said || Date.now() > listeningUntil.current) return
    actions.current = said.actions
    say('quickadd:said', { message: said.message, type: said.type ?? 'success', actions: said.actions.map((a) => a.label) })
  }, [said])
}
