import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    // On a direct task link React mounts the child effect first. Make
    // sure the place opens underneath it, never as the active dialog.
    const parent = d.parentElement?.closest('dialog')
    if (parent && !parent.open) parent.showModal()
    if (!d.open) d.showModal()
    d.querySelector<HTMLInputElement>('input[data-first]')?.focus()
    return () => d.close()
  }, [])
  return (
    <dialog
      className="sc-sheet sc-base"
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button onClick={close} aria-label="Close">
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  )
}
