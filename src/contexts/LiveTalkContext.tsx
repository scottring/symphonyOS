// The conversation beside a day being talked through (LiveDay.tsx). The shell
// owns the one assistant; the page draws its words next to the day instead of
// in the side column. Present only while a day is open for talking.

import { createContext, useContext } from 'react'
import type { ChatMessage } from '@/types/chat'
import type { ChangeSet } from '@/lib/canvas/changeCard'

export interface LiveTalk {
  messages: ChatMessage[]
  busy: boolean
  error: string | null
  /** What was just said, already drawn while the answer is still coming. */
  arriving?: ChangeSet | null
  send: (text: string) => void
  /** Words the page read by itself, and what it did about them: kept in the talk, never sent to the AI. */
  plain?: (text: string, reply: string) => void
  /** Begin a new conversation; the old one stays in chat history. */
  fresh: () => void
  onSourceClick: (noteId: string) => void
}

const LiveTalkContext = createContext<LiveTalk | null>(null)
export const LiveTalkProvider = LiveTalkContext.Provider
export const useLiveTalk = () => useContext(LiveTalkContext)

/** Is a day open for talking at this address? Its date when it is. */
export function liveDayAt(pathname: string, search: string, today: string): string | null {
  if (pathname !== '/today') return null
  const q = new URLSearchParams(search)
  if (q.get('live') !== '1') return null
  const date = q.get('date')
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today
}
