import { filterTasksForLayers } from '@/lib/today/domainFilter'
import type { Layer } from '@/lib/domains'
import { localYmd } from '@/lib/cadence/config'
import { townWhen } from '@/lib/town/townNotes'
import type { TownBuilding } from '@/lib/town/places'
import type { Task } from '@/types/task'

export function campusPlaces(
  buildings: readonly TownBuilding[],
  tasks: Task[],
  userId: string,
  layers: ReadonlySet<Layer>,
  now: Date,
) {
  const open = filterTasksForLayers(tasks, layers).filter(
    (t) => t.userId === userId && !t.completed && !t.parentTaskId && !t.isGoal && t.place,
  )
  return buildings.map((b) => {
    const rows = open
      .filter((t) => b.id === t.place || b.rooms.some((r) => r.id === t.place))
      .map((t) => {
        const scheduledFor = t.scheduledFor ?? t.plannedOn ?? t.dueOn ?? t.neededOn
        const today =
          townWhen(
            { scheduledFor, bucket: t.bucket, endsOn: t.endsOn, weekStart: t.weekStart && localYmd(t.weekStart) },
            now,
          ) === 'today' || !!t.focus?.some((f) => f.userId === userId && localYmd(f.date) === localYmd(now))
        return {
          task: t,
          id: t.id,
          from: t.place!,
          title: t.title,
          today,
          date: scheduledFor,
          dateLabel: t.scheduledFor
            ? ''
            : t.plannedOn
              ? 'Planned '
              : t.dueOn
                ? 'Due '
                : t.neededOn
                  ? 'Needed '
                  : '',
          room: b.rooms.find((r) => r.id === t.place)?.name,
        }
      })
      .sort(
        (a, b) =>
          Number(b.today) - Number(a.today) || (a.date?.getTime() ?? Infinity) - (b.date?.getTime() ?? Infinity),
      )
    return { ...b, rows, active: rows.some((r) => r.today) }
  })
}
export type Place = ReturnType<typeof campusPlaces>[number]
