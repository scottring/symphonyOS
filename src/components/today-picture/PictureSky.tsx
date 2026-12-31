import { useRef, useEffect, type ReactNode } from 'react'
import { useAssistantLauncher } from '@/contexts/AssistantLaunchContext'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Inbox, Menu } from 'lucide-react'
import { PageLinks, SecondaryLinks } from '../layout/PageLinks'
import { backgroundArt } from '@/components/place/panoramas'
import { useSceneryPreferences } from '@/hooks/useSceneryPreferences'
import '@/styles/today-picture.css'

/**
 * The sky every picture page stands under (Today, Week, Later). The chosen print at its foot, the
 * pages in one line, the Inbox in plain sight, ‹ › through the page's own
 * periods, then the heading — and whatever the page draws in its sky
 * (the sun's path on Today, the week's days, the year's months).
 */

export type PicturePageId = 'today' | 'week' | 'later'

export interface PictureStep { prevLabel: string; nextLabel: string; onPrev: () => void; onNext: () => void; back?: { label: string; onBack: () => void } }

/** The pages in one line, the Inbox, the menu and ‹ ›. */
export function PictureBar({ page, step, inboxCount = 0 }: { page: PicturePageId; step?: PictureStep; inboxCount?: number }) {
  const menu = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const outside = (e: Event) => {
      const box = menu.current
      if (box?.open && e.target instanceof Node && !box.contains(e.target)) box.open = false
    }
    const escape = (e: KeyboardEvent) => {
      const box = menu.current
      if (e.key === 'Escape' && box?.open) {
        box.open = false
        box.querySelector('summary')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  const { openAssistant } = useAssistantLauncher()
  return (
    <div className="tp-sky-bar">
      <nav className="tp-pill" aria-label="Pages">
        <PageLinks current={page}/>
      </nav>
      <div className="tp-arrows">
        {/* The Inbox in plain sight (Scott, 2026-12-04), with what's waiting in it. */}
        <Link to="/inbox" className="tp-round tp-inbox"
          aria-label={`Inbox${inboxCount ? `, ${inboxCount} ${inboxCount === 1 ? 'item' : 'items'}` : ''}`}>
          <Inbox size={18} aria-hidden="true" /><span>Inbox</span>
          {inboxCount > 0 && <span className="tp-count">{inboxCount}</span>}
        </Link>
        <details ref={menu} className="tp-menu">
          <summary className="tp-round" aria-label="More pages"><Menu size={18} aria-hidden="true" /></summary>
          <div className="tp-menu-list">
            <button type="button" onClick={(e) => {
              e.currentTarget.closest('details')?.removeAttribute('open')
              openAssistant()
            }}>Chat with Symphony</button>
            <SecondaryLinks current={page}/>
          </div>
        </details>
        {step?.back && <button type="button" className="tp-round tp-back" onClick={step.back.onBack}>{step.back.label}</button>}
        {step && <button type="button" className="tp-round" aria-label={step.prevLabel} onClick={step.onPrev}><ChevronLeft size={20} aria-hidden="true" /></button>}
        {step && <button type="button" className="tp-round" aria-label={step.nextLabel} onClick={step.onNext}><ChevronRight size={20} aria-hidden="true" /></button>}
      </div>
    </div>
  )
}

export function PictureSky({ page, label, eyebrow, title, sentence, step, inboxCount = 0, children }: {
  page: PicturePageId
  /** What the sky shows, for screen readers ("Friday 4 December", "Week of 30 November"). */
  label: string
  eyebrow?: ReactNode
  title: ReactNode
  sentence?: ReactNode
  /** ‹ › through this page's periods, and the way back to the current one. */
  step?: PictureStep
  inboxCount?: number
  /** The page's own drawing in the sky. */
  children?: ReactNode
}) {
  const { showScenery, sceneryBackground } = useSceneryPreferences()
  const art = backgroundArt(sceneryBackground)
  return (
    <section className="tp-sky" aria-label={label}>
      {showScenery && <img className="tp-print" src={art.headingSrc ?? art.src} alt="" aria-hidden="true" draggable={false} />}
      <PictureBar page={page} step={step} inboxCount={inboxCount} />
      <div className="tp-head">
        {eyebrow && <div className="tp-eyebrow">{eyebrow}</div>}
        <h1 className="tp-title">{title}</h1>
        {sentence && <p className="tp-sentence">{sentence}</p>}
      </div>
      {children}
    </section>
  )
}
