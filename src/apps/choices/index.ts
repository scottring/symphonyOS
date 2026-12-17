import { lazyWithRetry } from '@/lib/lazyWithRetry'
import type { AppDef } from '@/shell/types'

const ChoicesApp = lazyWithRetry(() => import('./ChoicesApp').then((m) => ({ default: m.ChoicesApp })))

// The comparison page. No sidebar entry and no selection kind: it opens from a
// goal's Choices section.
export const choicesAppDef: AppDef = {
  id: 'choices',
  route: '/choice',
  Component: ChoicesApp,
}
