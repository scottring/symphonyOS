// src/components/canvas/week/GiveItADay.tsx
//
// "Give it a day": the week's days as buttons — the keyboard and touch
// alternative to dragging a row onto a day (approved week composition,
// 2026-10-10). A small popover beside the row on a desk; a row of day chips
// in the flow on a phone. Days already behind us are offered but refused,
// the week's drag rule (past days are not placed onto).

import { useEffect, useRef, type KeyboardEvent } from 'react'
import { localYmd } from '@/lib/cadence/config'
import { dayChipLabel } from './compactWeek'

export function GiveItADay({ title, days, current, onPick, onClose, inline = false, label = 'Give it a day', describe, onClear }: {
  /** A day's spoken label with what is already on it, by YYYY-MM-DD. */
  describe?: Record<string, string>
  title: string
  days: Date[]
  /** The day it is on now (a move), shown pressed. */
  current?: string | null
  onPick: (day: Date) => void
  onClose: () => void
  inline?: boolean
  label?: string
  /** "No day": takes the day away, the task stays on the week (the Week's
   *  list, 2026-11-07). Absent: not offered. */
  onClear?: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const today = localYmd(new Date())
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose })
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus()
  }, [])
  useEffect(() => {
    if (inline) return
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) closeRef.current() }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [inline])
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return }
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1
    items[(i + step + items.length) % items.length]?.focus()
    e.preventDefault()
  }
  return (
    <div ref={ref} role="group" aria-label={`${label}: ${title}`} className={`cw-giveday${inline ? ' is-inline' : ''}`} onKeyDown={onKey}>
      {!inline && <div className="cw-giveday-head">{label}</div>}
      <div className="cw-giveday-days">
        {days.map((d) => {
          const key = localYmd(d)
          const past = key < today
          return (
            <button key={key} type="button" className={`cw-daychip${key === today ? ' is-today' : ''}`} disabled={past}
              aria-pressed={current === key} aria-label={describe?.[key] ?? d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
              onClick={() => onPick(d)}>
              {dayChipLabel(d)}
            </button>
          )
        })}
        {onClear && <button type="button" className="cw-daychip cw-daychip-clear" onClick={onClear}>No day</button>}
      </div>
    </div>
  )
}
