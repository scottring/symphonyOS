import { lazyWithRetry } from '@/lib/lazyWithRetry'
import type { AppDef } from '@/shell/types'

const SettingsApp = lazyWithRetry(() => import('./SettingsApp').then((m) => ({ default: m.SettingsApp })))

export const settingsAppDef: AppDef = {
  id: 'settings',
  route: '/settings',
  Component: SettingsApp,
}
