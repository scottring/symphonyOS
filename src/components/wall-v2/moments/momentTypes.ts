// What the Shell hands the kitchen wall's Home about each kid and the day's
// hand-offs. These outlived the first by-time-of-day wall (WallMoments,
// retired).
import type { FamilyMember } from '@/types/family'
import type { KidRow } from '@/lib/wall/kidDayModel'

export interface MomentKid {
  member: FamilyMember
  special: string | null
  hint: string | null
  /** Things to bring / needed (today in the morning, tomorrow in the evening). */
  needed: string[]
  homeworkDue: string[]
  /** Afternoon: homework and math/reading practice, each ticked off here. */
  afterSchool: KidRow[]
}

export interface MomentHandoff { key: string; time: string; prompt: string }
