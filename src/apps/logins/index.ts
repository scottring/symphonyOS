import { lazyWithRetry } from '@/lib/lazyWithRetry'
import type { AppDef } from '@/shell/types'

const LoginsApp = lazyWithRetry(() => import('./LoginsApp').then((m) => ({ default: m.LoginsApp })))

// Logins: site, username and a password hint. Owner-only — never on the wall,
// never shared with the household. No selection kind.
export const loginsAppDef: AppDef = {
  id: 'logins',
  route: '/logins',
  Component: LoginsApp,
}
