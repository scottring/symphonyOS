// The Mac app's floating Quick Add (⌃⌥Space) is its own small window, and the
// main Symphony window, usually hidden, does the saving: it already holds the
// people, calendars and save rules, so the little window loads no tasks and
// opens no subscriptions. These are the messages between the two.
import { desktopEmit, onDesktopEvent } from '@/lib/desktop'

/** Names the box needs to understand what you type. */
export interface QuickAddNames {
  projects: Array<{ id: string; name: string }>
  contacts: Array<{ id: string; name: string }>
  familyMembers: Array<{ id: string; name: string }>
  /** Calendar an event would go to, by life area ('' = no area chosen). */
  calendars: Record<string, string | null>
}

export type QuickAddKind = 'add' | 'rich' | 'note' | 'scratchpad' | 'events'
export interface QuickAddRequest { id: string; at: number; kind: QuickAddKind; args: unknown[] }
export interface QuickAddDone { id: string; ok: boolean }
/** What Symphony said about the save: where it went, and what you can do next. */
export interface QuickAddSaid { message: string; type: 'success' | 'error' | 'info' | 'warning'; actions: string[] }
/** Things that leave the box for the main window, or act on what was said. */
export type QuickAddGo =
  | { what: 'ask' | 'find'; text: string }
  | { what: 'paper' | 'school' }
  | { what: 'action'; index: number }

/** After this long without an answer the box saves to the Inbox by itself, and
 *  the main window, if it wakes up later, ignores the request. */
export const ANSWER_WITHIN_MS = 4000

interface Messages {
  'quickadd:hello': null
  'quickadd:names': QuickAddNames
  'quickadd:do': QuickAddRequest
  'quickadd:got': { id: string }
  'quickadd:done': QuickAddDone
  'quickadd:said': QuickAddSaid
  'quickadd:go': QuickAddGo
  /** To the shell: put the box away / bring the main window forward instead. */
  'quickadd:close': null
  'quickadd:open-main': null
  /** From the shell: the box is on screen. */
  'quickadd:shown': null
}

export const say = <K extends keyof Messages>(event: K, payload: Messages[K]) => desktopEmit(event, payload)
export const hear = <K extends keyof Messages>(event: K, fn: (payload: Messages[K]) => void) => onDesktopEvent<Messages[K]>(event, fn)

/** Dates cross as text; this puts the one that matters back. */
export function reviveArgs(kind: QuickAddKind, args: unknown[]): unknown[] {
  if (kind !== 'rich') return args
  const data = args[0] as { scheduledFor?: string | Date }
  return [{ ...data, scheduledFor: data.scheduledFor ? new Date(data.scheduledFor) : undefined }]
}
