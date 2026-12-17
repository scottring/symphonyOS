import { lazyWithRetry } from '@/lib/lazyWithRetry'
import type { AppDef } from '@/shell/types'

const HistoryApp = lazyWithRetry(() => import('./HistoryApp').then((m) => ({ default: m.HistoryApp })))

// History (completed-tasks archive). It does not own a selection kind — opening
// an archived task delegates to the tasks app's /task/:id route (see HistoryApp).
export const historyAppDef: AppDef = {
  id: 'history',
  route: '/history',
  Component: HistoryApp,
}
