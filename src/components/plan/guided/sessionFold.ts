import type { ReactNode } from 'react'

/** What the current planning step asks of the Week's side sheet (PaperFold's
 *  `drive`), and on the look back what that sheet shows instead of Later:
 *  last week, with its choices. */
export interface SessionFold {
  stepId: string | null
  drive: { above?: boolean; calendar?: boolean }
  /** The look back's body; null on every other step. */
  look: ReactNode | null
  /** A writing step: the page opens its write line. */
  write?: boolean
}
