// src/apps/tasks/TasksApp.tsx
import { Suspense, useMemo } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { openingView } from '@/lib/town/openingView';
import { ListsProvider } from '@/contexts/ListsContext';
import { NotesProvider } from '@/contexts/NotesContext';
import { GoalsProvider } from '@/contexts/GoalsContext';
import { AppShellChromeContext, type AppShellChromeContextValue } from '@/contexts/AppShellChromeContext';
import { useScratchpadHidden } from '@/hooks/useScratchpadHidden';
import { HomeViewContainer } from './HomeViewContainer';
import { lazyPrefetched } from '@/lib/lazyWithRetry';
import { TaskViewRoute } from './TaskViewRoute';
import { LaterPage } from './LaterPage';

const InboxViewContainer = lazyPrefetched(() => import('./InboxViewContainer').then((m) => ({ default: m.InboxViewContainer })));

// TasksApp is the index app at `/` (after the P4.8 cutover). Its inner
// Routes handle both:
// - the cutover paths: `/`, `/today`, `/inbox`, `/task/:taskId`
// - the legacy parallel paths under `/tasks-new/*` (kept for old links):
//   `tasks-new`, `tasks-new/today`,
//   `tasks-new/inbox`, `tasks-new/task/:taskId`
//
// Both branches use the same containers (HomeViewContainer, InboxViewContainer,
// TaskViewRoute), so behavior is identical. The /tasks-new/* paths stay so old
// links still open.

export function TasksApp() {
  // HomeHeader (rendered by HomeView) consumes AppShellChrome. The Today AI
  // button toggles the right-rail assistant, whose shared visibility lives in
  // useScratchpadHidden (the same state Shell.tsx's ShellAssistantHost reads),
  // so the masthead button and the rail stay in sync.
  const { hidden, setHidden } = useScratchpadHidden();
  const chrome = useMemo<AppShellChromeContextValue>(
    () => ({
      chatOpen: !hidden,
      onChatOpenChange: (open: boolean) => setHidden(!open),
    }),
    [hidden, setHidden],
  );

  return (
    <AppShellChromeContext.Provider value={chrome}>
      <GoalsProvider>
        <ListsProvider>
          <NotesProvider>
            <Routes>
            {/* Cutover paths (active when feature flag enabled) */}
            <Route path="/" element={<Navigate to={openingView(window.innerWidth, window.innerHeight)} replace />} />
            <Route path="today" element={<HomeViewContainer key="today" />} />
            <Route path="inbox" element={<Suspense fallback={null}><InboxViewContainer /></Suspense>} />
            <Route path="task/:taskId" element={<TaskViewRoute />} />
            {/* The Week BENCH (streamlined vision Phase 1): the provisioning
                surface — HomeView pinned to its week grid at its own route.
                Not a horizon rung; paper owns planning. */}
            <Route path="week" element={<HomeViewContainer key="week" fixedView="week" />} />
            {/* /month, /season and /year are their own apps (apps/plan); the
                Shell never routes them here. */}
            {/* Someday has a door again: the shelf you can take things back off (2026-09-20). */}
            <Route path="later" element={<LaterPage />} />
            {/* Goals by month, season and year are gone (2026-12-16): what was
                open on them is on Later, and old links land there. */}
            {['someday', 'month', 'season', 'year', 'goals/*'].map((path) => <Route key={path} path={path} element={<Navigate to="/later" replace />} />)}
            {['overview', 'guide'].map((path) => <Route key={path} path={path} element={<Navigate to="/today" replace />} />)}
            {/* Legacy parallel paths (always available; planned to remove in P5) */}
            <Route path="tasks-new" element={<Navigate to="/tasks-new/today" replace />} />
            <Route path="tasks-new/today" element={<HomeViewContainer key="today" />} />
            <Route path="tasks-new/inbox" element={<Suspense fallback={null}><InboxViewContainer /></Suspense>} />
            <Route path="tasks-new/task/:taskId" element={<TaskViewRoute />} />
            </Routes>
          </NotesProvider>
        </ListsProvider>
      </GoalsProvider>
    </AppShellChromeContext.Provider>
  );
}
