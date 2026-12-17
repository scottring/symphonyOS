import { lazyWithRetry } from '@/lib/lazyWithRetry'
import type { AppDef } from '@/shell/types'

const NotesApp = lazyWithRetry(() => import('./NotesApp').then((m) => ({ default: m.NotesApp })))

// The notes stream. No selection kind — a note opens in NoteModal from the
// page's own `?note=` param rather than through the global DetailPanel.
export const notesAppDef: AppDef = {
  id: 'notes',
  route: '/notes',
  Component: NotesApp,
}
