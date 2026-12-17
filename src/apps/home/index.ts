// src/apps/home/index.ts
import { lazyWithRetry } from '@/lib/lazyWithRetry'
import type { AppDef } from '@/shell/types'

const HomeApp = lazyWithRetry(() => import('./HomeApp').then((m) => ({ default: m.HomeApp })))

// House (rooms/assets) surface. HomeApp owns its internal <Routes>; the Shell
// mounts it at /home/* so those relative segments (space/:id, asset/:id, …)
// resolve. No App-only providers wrapped it in the legacy ViewRouter, so it
// needs no extra wrapping here.
export const homeAppDef: AppDef = {
  id: 'home',
  route: '/home',
  Component: HomeApp,
}
