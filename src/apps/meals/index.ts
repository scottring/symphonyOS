import { lazyWithRetry } from '@/lib/lazyWithRetry'
import type { AppDef } from '@/shell/types'

const MealsApp = lazyWithRetry(() => import('./MealsApp').then((m) => ({ default: m.MealsApp })))

export const mealsAppDef: AppDef = {
  id: 'meals',
  route: '/meals',
  Component: MealsApp,
}
