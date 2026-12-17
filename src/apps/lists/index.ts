import { lazyWithRetry } from '@/lib/lazyWithRetry'
import type { AppDef } from '@/shell/types'

const ListsApp = lazyWithRetry(() => import('./ListsApp').then((m) => ({ default: m.ListsApp })))

export const listsAppDef: AppDef = {
  id: 'lists',
  route: '/lists',
  Component: ListsApp,
}
