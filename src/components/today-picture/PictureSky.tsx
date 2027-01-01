import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { AppMenu } from '../layout/AppMenu'
import { useSceneryPreferences } from '@/hooks/useSceneryPreferences'
import '@/styles/today-picture.css'

/**
 * The park every picture page stands under (Week, Later): the menu, the
 * heading, ‹ › through the page's own periods, and whatever the page draws on
 * it (the week's days). Today lays its own out (TodayPicture).
 */

export interface PictureStep { prevLabel: string; nextLabel: string; onPrev: () => void; onNext: () => void; back?: { label: string; onBack: () => void } }

/** ‹ › through the page's own days or weeks, and the way back to now. It sits
 *  with the date it changes; the menu above is the same on every page. */
export function PictureStepper({ step }: { step: PictureStep }) {
  return (
    <span className="tp-stepper">
      <button type="button" className="tp-round" aria-label={step.prevLabel} onClick={step.onPrev}><ChevronLeft size={20} aria-hidden="true" /></button>
      <button type="button" className="tp-round" aria-label={step.nextLabel} onClick={step.onNext}><ChevronRight size={20} aria-hidden="true" /></button>
      {step.back && <button type="button" className="tp-round tp-back" onClick={step.back.onBack}>{step.back.label}</button>}
    </span>
  )
}

export function PictureSky({ label, eyebrow, title, sentence, step, children }: {
  /** What the sky shows, for screen readers ("Friday 4 December", "Week of 30 November"). */
  label: string
  eyebrow?: ReactNode
  title: ReactNode
  sentence?: ReactNode
  /** ‹ › through this page's periods, and the way back to the current one. */
  step?: PictureStep
  /** The page's own drawing in the sky. */
  children?: ReactNode
}) {
  const { showScenery } = useSceneryPreferences()
  return (
    <section className={`tp-sky${showScenery ? ' has-photo' : ''}`} aria-label={label}>
      <div className="tp-sky-bar"><AppMenu /></div>
      <div className="tp-head">
        {(eyebrow || step) && <div className="tp-eyebrow">{eyebrow && <span>{eyebrow}</span>}{step && <PictureStepper step={step} />}</div>}
        <h1 className="tp-title">{title}</h1>
        {sentence && <p className="tp-sentence">{sentence}</p>}
      </div>
      {children}
    </section>
  )
}
