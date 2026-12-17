import { lazyWithRetry } from '@/lib/lazyWithRetry'
import type { AppDef } from '@/shell/types'

const ContactsApp = lazyWithRetry(() => import('./ContactsApp').then((m) => ({ default: m.ContactsApp })))

// Contacts (list + detail). It does not own a selection kind — opening a task
// from a contact delegates to the tasks app's /task/:id route (see ContactsApp).
export const contactsAppDef: AppDef = {
  id: 'contacts',
  route: '/contacts',
  Component: ContactsApp,
}
