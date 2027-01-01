// The phone's More: the menu's own columns, risen from the dock.
import { useEffect, useRef } from 'react'
import { MorePanel } from './MorePanel'

export function MoreSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const sheet = useRef<HTMLDivElement>(null)
  // A modal sheet: focus moves in on open and Escape closes it.
  useEffect(() => {
    if (!isOpen) return
    sheet.current?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true })
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) onClose() }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [isOpen, onClose])
  if (!isOpen) return null
  return (
    <>
      <div className="am-scrim" onClick={onClose} />
      <div ref={sheet} role="dialog" aria-modal="true" aria-label="More pages" className="am-panel am-sheet">
        <MorePanel phone onClose={onClose} />
      </div>
    </>
  )
}
