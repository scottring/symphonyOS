import type { Task } from '@/types/task'

/** When a to-do was added, and how, in one quiet line: what the Inbox row and
 *  the details say under the title. Only what the record shows. */
export function taskSourceLine(task: Pick<Task, 'createdAt' | 'captureId' | 'captureMeta'>, now = new Date()): string | null {
  const at = task.createdAt ? new Date(task.createdAt) : null
  if (!at || Number.isNaN(at.getTime())) return null
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000)
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const when = days <= 0 ? `today, ${time}`
    : days === 1 ? `yesterday, ${time}`
      : days < 7 ? at.toLocaleDateString('en-US', { weekday: 'long' })
        : at.toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
  const how = task.captureMeta ? 'From a photo' : task.captureId ? 'From a page or message' : 'Added'
  return `${how}${how === 'Added' ? ' ' : ', '}${when}`
}
