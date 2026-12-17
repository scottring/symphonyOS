// src/apps/tasks/index.ts
import type { AppDef } from '@/shell/types';
import { TasksApp } from './TasksApp';
import { lazyPrefetched } from '@/lib/lazyWithRetry';

const TaskDetailPanel = lazyPrefetched(() => import('./TaskDetailPanel').then((m) => ({ default: m.TaskDetailPanel })));

export const tasksAppDef: AppDef = {
  id: 'tasks',
  // Tasks is the index app (the default app at /). With `index: true`,
  // ShellRoutes falls through to TasksApp for any path not claimed by
  // another app — so /today, /inbox, /task/:id all flow into TasksApp's
  // internal Routes, including the old /tasks-new/* links.
  route: '/',
  index: true,
  Component: TasksApp,
  DetailPanelComponent: TaskDetailPanel,
  ownsSelectionKinds: ['task', 'routine', 'event', 'meal'],
};
