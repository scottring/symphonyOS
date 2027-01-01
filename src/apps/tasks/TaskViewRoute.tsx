// src/apps/tasks/TaskViewRoute.tsx
// One set of details everywhere (Scott, 2027-01-01): an old link to
// /task/:taskId opens the same strip Today and the Inbox do.
import { Navigate, useParams } from 'react-router-dom';

export function TaskViewRoute() {
  const { taskId } = useParams<{ taskId: string }>();
  return <Navigate to={taskId ? `/today?detail=task:${taskId}` : '/today'} replace />;
}
