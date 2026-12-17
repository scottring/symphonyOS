import { lazyWithRetry } from '@/lib/lazyWithRetry'
import type { AppDef } from '@/shell/types'

const DocumentsApp = lazyWithRetry(() => import('./DocumentsApp').then((m) => ({ default: m.DocumentsApp })))

// Documents shelf. No selection kind — documents open via a signed URL in a
// new tab rather than through the global DetailPanel.
export const documentsAppDef: AppDef = {
  id: 'documents',
  route: '/documents',
  Component: DocumentsApp,
}
