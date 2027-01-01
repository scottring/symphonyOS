import type { ReactNode } from 'react'
import type { TimelineItem } from '@/types/timeline'
import type { DayPrep } from '@/lib/today/dayPrep'
import type { FamilyMember } from '@/types/family'
import { ScheduleActionsProvider, type ScheduleActionsValue } from '@/contexts/ScheduleActionsContext'

const people = ['Alex', 'Sam', 'Liam', 'Mia'].map((name, i) => ({ name, id: name, initials: name[0], color: ['teal', 'blue', 'green', 'pink'][i] })) as FamilyMember[]

/** Development only: what the samples' cards stand for. */
// eslint-disable-next-line react-refresh/only-export-components
export function sampleOriginal(id: string, title: string): Partial<TimelineItem> {
  const bare = id.replace(/^(task|event|routine)-/, '')
  if (id.startsWith('event')) return { originalEvent: { id: bare, google_event_id: bare, title } as unknown as TimelineItem['originalEvent'] }
  if (id.startsWith('routine')) return { originalRoutine: { id: bare, name: title } as TimelineItem['originalRoutine'] }
  return { originalTask: { id: bare, title } as TimelineItem['originalTask'] }
}

/** Development only: an invented day's prep. */
// eslint-disable-next-line react-refresh/only-export-components
export const samplePrep: DayPrep = { day: 'A full afternoon: leave room between the call and skating.', prepared: new Date(2027, 0, 4, 20, 3), sections: [
  { name: 'Heads up', lines: ['Skating and school pickup both need someone at 5:15 PM.', 'Call the dentist about Tuesday before they close at 4 PM.'] },
  { name: 'Ready for you', lines: ['The tax papers Robin asked for are in the Taxes note.'] },
  { name: 'Couldn’t check', lines: ['The work calendar did not answer.'] },
] }

/** Development only: controls that open and do nothing. */
export function SampleActions({ members = people, children }: { members?: FamilyMember[]; children: ReactNode }) {
  const no = () => undefined
  const value = {
    onToggleTask: no, onToggleWaiting: no, onUpdateTask: no, onPushTask: no, onDeleteTask: no, onAssignTaskAll: no, onAssignEventAll: no, onAssignRoutineAll: no,
    onCompleteRoutine: no, onSkipRoutine: no, onMoveRoutineToDay: async () => true, onUpdateRoutine: no, onCompleteEvent: no, onSkipEvent: no, onUpdateEventContext: no,
    projects: [], contacts: [], lists: [], familyMembers: members.map((m) => ({ ...m, initials: m.initials ?? m.name[0] })),
  } as unknown as ScheduleActionsValue
  return <ScheduleActionsProvider value={value}>{children}</ScheduleActionsProvider>
}
