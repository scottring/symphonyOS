// src/apps/wall-v2/index.ts
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import type { AppDef } from '@/shell/types';

// Fetched only by the wall, never by a phone or laptop. Its styles come first.
const WallV2App = lazyWithRetry(async () => {
  const [m] = await Promise.all([import('./WallV2App'), import('@/styles/wall')]);
  return { default: m.WallV2App };
});

export const wallV2AppDef: AppDef = {
  id: 'wall-v2',
  route: '/wall-v2',
  Component: WallV2App,
  // Same chromeless contract as /wall — kiosk surface owns the whole viewport.
  chromeless: true,
};
