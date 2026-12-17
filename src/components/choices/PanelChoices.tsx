import { useGoalChoices } from '@/hooks/useChoices'
import type { Task } from '@/types/task'
import { ChoicesSection } from './ChoicesSection'
import { GoalLogSection } from './GoalLogSection'

/** A task's comparisons (which contractor, which camp) and the calls and
 *  visits behind them. Only where there are some: most tasks compare nothing. */
export function PanelChoices({ task }: { task: Pick<Task, 'id' | 'context' | 'scope'> }) {
  const goal = { kind: 'task', id: task.id } as const
  const { rows } = useGoalChoices(goal)
  if (rows.length === 0) return null
  return (
    <>
      <ChoicesSection goal={goal} />
      <GoalLogSection goal={goal} goalContext={task.context ?? null} goalScope={task.scope ?? 'individual'} />
    </>
  )
}
