// Linked goals (Scott, 2026-11-29): a row's quiet link button. It opens a
// short checklist of the items one level up this line may be for — one, or
// several (Scott, 2026-11-30) — ticked where it is for them. Optional: a line
// with nothing ticked is a plain line of its own period, as it always was.
// The menu stays open while ticking, so several can be ticked in one go.

import { useEffect, useRef, useState } from 'react'
import { Check, Link2 } from 'lucide-react'
import './sheet.css'

export interface LinkChoice { id: string; title: string }

export function LinkMenu({ title, aboveWord, choices, linkedIds, onToggle, disabled }: {
  /** The row's own words, for the button's name. */
  title: string
  /** "Fall", "November", "2026": the level above, by name. */
  aboveWord: string
  /** The items above it may be for: the open ones, and any it is for already. */
  choices: LinkChoice[]
  /** The ones it is for now (Scott, 2026-11-30: a line may be for several). */
  linkedIds: string[]
  /** Tick (link) or untick (unlink) one. */
  onToggle: (id: string) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  // The caller lists any linked item no longer open above too, so it can be unticked.
  const shown = choices
  if (shown.length === 0) return null
  const linked = linkedIds.length > 0
  const name = linked ? `Change what ${title} is for` : `Link ${title} to ${aOrAn(aboveWord)} ${aboveWord} goal`
  return (
    <span className={`link-menu${linked ? ' is-linked' : ''}${open ? ' is-open' : ''}`} ref={ref}>
      <button type="button" className="link-menu-btn" aria-label={name} title={linked ? 'Linked — change what it is for' : `Link to ${aOrAn(aboveWord)} ${aboveWord} goal`}
        aria-expanded={open} aria-haspopup="menu" disabled={disabled} onClick={() => setOpen(!open)}>
        <Link2 size={14} aria-hidden="true" />
      </button>
      {open && <div className="link-menu-pop" role="menu" aria-label={name}>
        <p className="link-menu-head">For which {aboveWord} goals? Optional — tick one or more.</p>
        <div className="link-menu-list">
          {shown.map((c) => {
            const on = linkedIds.includes(c.id)
            return <button key={c.id} type="button" role="menuitemcheckbox" aria-checked={on} className={`link-menu-item${on ? ' is-on' : ''}`}
              onClick={() => onToggle(c.id)}>
              <span className="link-menu-box" aria-hidden="true">{on && <Check size={12} strokeWidth={3} />}</span>
              <span>{c.title}</span>
            </button>
          })}
        </div>
      </div>}
    </span>
  )
}

const aOrAn = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a')
