// When, Who and Area as chips in plain sight: one tap each, and what is chosen
// is filled in (the approved to-do details, 2027-01-01).
import type { Task, TaskContext } from '@/types/task'
import type { FamilyMember } from '@/types/family'
import type { TriageWhen } from '@/components/schedule/TriageWhenMenu'
import { getBaseDate } from '@/lib/dateHelpers'
import { isSameDay } from '@/lib/dateUtils'
import { committedWeekOf } from '@/lib/planning/taskTiming'
import { localYmd, readCadenceConfig, weekStartAnchor } from '@/lib/cadence/config'

const Chip = ({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) =>
  <button type="button" className="dt-chip" aria-pressed={on} onClick={onClick}>{label}</button>

/** Which of the four plain answers a task's own timing is, if any. */
export function whenOf(task: Pick<Task, 'scheduledFor' | 'bucket' | 'commitments' | 'weekStart'>, now = new Date()): TriageWhen | null {
  if (task.scheduledFor) {
    const day = new Date(task.scheduledFor)
    if (isSameDay(day, now)) return 'today'
    const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1)
    return isSameDay(day, tomorrow) ? 'tomorrow' : null
  }
  const week = committedWeekOf(task)
  if (week) return localYmd(week) === localYmd(weekStartAnchor(now, readCadenceConfig().weekStartsOn)) ? 'this-week' : null
  return task.bucket === 'someday' ? 'someday' : null
}

const WHENS: { when: TriageWhen; label: string }[] = [
  { when: 'today', label: 'Today' }, { when: 'tomorrow', label: 'Tomorrow' }, { when: 'this-week', label: 'This week' }, { when: 'someday', label: 'Later' },
]

export function WhenChips({ task, onPick }: { task: Task; onPick?: (when: TriageWhen) => void }) {
  if (!onPick) return null
  const on = whenOf(task, getBaseDate(0))
  return <>{WHENS.map((w) => <Chip key={w.when} on={on === w.when} label={w.label} onClick={() => { if (on !== w.when) onPick(w.when) }} />)}</>
}

export function WhoChips({ members, selected, onChange }: { members: FamilyMember[]; selected: string[]; onChange: (ids: string[]) => void }) {
  return <>{members.map((m) => {
    const on = selected.includes(m.id)
    return <Chip key={m.id} on={on} label={m.name} onClick={() => onChange(on ? selected.filter((id) => id !== m.id) : [...selected, m.id])} />
  })}</>
}

const AREAS: { value: TaskContext; label: string }[] = [
  { value: 'family', label: 'Family' }, { value: 'personal', label: 'Personal' }, { value: 'work', label: 'Work' },
]

export function AreaChips({ value, onChange }: { value?: TaskContext | null; onChange: (next: TaskContext | undefined) => void }) {
  return <>{AREAS.map((a) => <Chip key={a.value} on={value === a.value} label={a.label} onClick={() => onChange(value === a.value ? undefined : a.value)} />)}</>
}
