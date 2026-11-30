// Linked goals (Scott, 2026-11-29): a row's quiet link button. It opens a
// short menu of the items one level up this line may be for, and "Unlink"
// when it is for one. Optional: a line with no link is a plain line of its
// own period, as it always was.

import { useEffect, useRef, useState } from 'react'
import { Link2 } from 'lucide-react'
import './sheet.css'

export interface LinkChoice { id: string; title: string }

export function LinkMenu({ title, aboveWord, choices, currentId, onLink, disabled }: {
  /** The row's own words, for the button's name. */
  title: string
  /** "Fall", "November", "2026": the level above, by name. */
  aboveWord: string
  /** The open items above it may be for. */
  choices: LinkChoice[]
  /** The one it is for now, if any. */
  currentId: string | null
  /** Link to one (an id) or unlink (null). */
  onLink: (id: string | null) => void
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
  const others = choices.filter((c) => c.id !== currentId)
  if (!currentId && others.length === 0) return null
  const pick = (id: string | null) => { setOpen(false); onLink(id) }
  const name = currentId ? `Change what ${title} is for` : `Link ${title} to ${aOrAn(aboveWord)} ${aboveWord} goal`
  return (
    <span className={`link-menu${currentId ? ' is-linked' : ''}${open ? ' is-open' : ''}`} ref={ref}>
      <button type="button" className="link-menu-btn" aria-label={name} title={currentId ? 'Linked — change or unlink' : `Link to ${aOrAn(aboveWord)} ${aboveWord} goal`}
        aria-expanded={open} aria-haspopup="menu" disabled={disabled} onClick={() => setOpen(!open)}>
        <Link2 size={14} aria-hidden="true" />
      </button>
      {open && <div className="link-menu-pop" role="menu" aria-label={name}>
        {currentId && <button type="button" role="menuitem" className="link-menu-item is-unlink" onClick={() => pick(null)}>
          Unlink — keep it as a plain line
        </button>}
        {others.length > 0 && <p className="link-menu-head">{currentId ? `Or for another ${aboveWord} goal` : `For ${aOrAn(aboveWord)} ${aboveWord} goal (optional)`}</p>}
        <div className="link-menu-list">
          {others.map((c) => <button key={c.id} type="button" role="menuitem" className="link-menu-item" onClick={() => pick(c.id)}>{c.title}</button>)}
        </div>
      </div>}
    </span>
  )
}

const aOrAn = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a')
