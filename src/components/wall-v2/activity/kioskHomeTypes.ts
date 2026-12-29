// The kitchen wall Home's data shapes: what the Shell hands the Home screen
// (KioskWallHome) and its stages. They outlived the first Home screen
// (KioskHomeV1, retired), so the names keep its V1 prefix.

import type { ReactNode } from 'react'
import type { WallJobsModel } from '@/lib/wall/jobs/wallJobs'
import type { JobComic } from '@/lib/wall/jobs/jobComics'
import type { FamilyMember } from '@/types/family'
import type { KidRow } from '@/lib/wall/kidDayModel'
import type { WallTodayRow, KidSchoolWork } from '@/lib/wall/wallMomentsModel'
import type { KidHomeworkRow } from '@/lib/wall/kidDayModel'
import type { TownNote } from '@/lib/town/townNotes'
import type { HouseWarning } from '@/lib/wall/lights/homeAssistant'
import type { ComingDay, OverviewCalendar, OverviewRow } from '@/lib/wall/activity/overview'
import type { DigestLine } from '@/lib/wall/school/schoolTodo'
import type { BedtimeGrid } from '@/lib/wall/activity/kioskRoutines'
import type { DayAnchors, KioskScreenPick } from '@/lib/wall/activity/kioskScreen'
import type { KioskDinner } from './KioskStages'
import type { KidMath } from '@/hooks/useKidMath'
import type { WallBoardData } from '@/lib/wall/activity/wallBoard'
import type { PushPreset } from '../WallV2ItemActionSheet'

export interface V1Kid {
  member: FamilyMember
  special: string | null
  tomorrowSpecial: string | null
  /** What goes in the bag today: the needed items (permission slip, library book). */
  bag: string[]
  morning: KidRow[]
  after: KidRow[]
  /** School papers (spec 2026-10-20): read-only here; the kid's page acts on them. */
  papers?: V1Paper[]
  /** School work (Scott, 2026-10-29): today's homework and practice, and
   *  homework due later this week. */
  work?: KidSchoolWork
  /** All open homework, whatever its day: it stays until it's ticked. */
  homework?: KidHomeworkRow[]
  /** What goes in the bag tomorrow (the calm wall's night screen). */
  tomorrowBag?: string[]
}

export interface V1Paper { dueOn?: Date | null; notes?: string; id: string; title: string; due: string | null; late: boolean; heldByName: string | null; done: boolean }

export interface V1Note { id: string; text: string; by: string | null }

export interface KioskHomeV1Props {
  pick: KioskScreenPick
  now: Date
  anchors: DayAnchors
  members: FamilyMember[]
  kids: V1Kid[]
  /** The rest screen's one sentence ("Pickup at 5:30 · Tacos at 6") and a second line. */
  restLine: string
  restSub: string | null
  notes: V1Note[]
  talks: V1Note[]
  dinner: KioskDinner | null
  have: number[]
  scale: number
  question: string | null
  bedtime: BedtimeGrid
  tomorrow: { label: string; outTheDoor: string | null; specials: { member: FamilyMember; text: string }[] }
  weekend: { rows: WallTodayRow[]; anytime: { title: string; owners: string[]; ids?: string[] }[]; /** Yesterday's unfinished family tasks. */ yesterday?: { id: string; title: string; owners: string[] }[]; tomorrow: WallTodayRow[]; tomorrowLabel: string }
  onTick: (member: FamilyMember, row: KidRow) => void
  onOpenKid: (member: FamilyMember) => void
  onToggleHave: (index: number) => void
  onScale: (n: number) => void
  onAddMissing: () => void
  onOpenRecipe: () => void
  onStartCooking: () => void
  onAnotherQuestion?: () => void
  onTapRow: (id: string) => void
  /** Opens a piece of school work by its task id: the whole title, the
   *  digest's notes, and Done (Scott, 2026-11-03: "it should be clickable on
   *  the home screen so you can see the details and check them off"). */
  onOpenWork?: (taskId: string) => void
  /** Ticks a task or routine on the day's lists off (Scott, 2026-10-17).
   *  `title` names it in the flash when it isn't one of today's rows. */
  onCompleteRow?: (id: string, title?: string) => void
  /** Moves a task (by its `task-` id) to another day, the way the move sheet
   *  does: what "Left from today" puts off to tomorrow at night. */
  onPushTask?: (id: string, preset: PushPreset) => void
  /** Puts a tick back (the Home's To do: tap again to undo). */
  onUndoRow?: (id: string, title?: string) => void
  /** One child's part of a school task, done or not: the last one finishes it. */
  onKidDone?: (taskId: string, kidId: string, done: boolean) => void
  /** The town (2026-12-16): the family's things by place, the school digest's
   *  own line, and the way into a building. Absent, Home is the paper sheet. */
  /** School work nobody has put a child on: it must not go missing. */
  schoolLoose?: (KidHomeworkRow & { owners?: string[] })[]
  town?: {
    plan?: import('@/lib/wall/activity/kitchenDay').KitchenDay | null
    displayScope?: string
    notes: TownNote[]; digest: DigestLine | null; onOpen: (building: string) => void
    /** Today's family calendar (the strip beside the town), and tomorrow's for the night. */
    calendar: OverviewCalendar; tomorrowCalendar: OverviewCalendar
    /** "Coming up" under the calendar: the next seven days, days with nothing left out. */
    coming?: ComingDay[]
    /** Today's to-dos with no time, school's own left out: counted on the
     *  House's sign, listed inside it (HouseStage). */
    todo: OverviewRow[]
    /** Tasks ticked off today, by name. */ done: string[]
  }
  /** Appliances, away mode and heaters from Home Assistant on the wall Pi
   *  (Scott, 2026-12-18). Absent off the Pi. A heater can be turned off here. */
  homeAlerts?: { warnings: HouseWarning[]; turnOff: (id: string) => void }
  /** The scratchpad: the night's talk-abouts open it. */
  onNotes: () => void
  /** More, in place of the side column (Kitchen wall v2). */
  aside?: ReactNode
  /** The conversation with Symphony, in place of the side column (stage 3).
   *  Full-stage moments keep their stage; the reply band shows it there. */
  talk?: ReactNode
  /** Math of the day: each kid's problem and streak, and opening it. */
  math?: KidMath
  onOpenMath?: (member: FamilyMember) => void
  /** The waits both ways and the newest digest's news (the calm wall,
   *  KioskWallHome, 2026-11-10). */
  board?: WallBoardData
  /** Today's page on the wall (the agenda): "Open the day", the untimed things. */
  onOpenDay?: () => void
  /** The School place: the digest's cards. */
  onOpenSchool?: () => void
  /** The Dinner place: tonight's dinner, large. */
  onOpenDinner?: () => void
  /** The kids' jobs today (spec 2026-12-02): guidance, never ticked here. */
  jobs?: WallJobsModel
  /** The Jobs board. */
  onTravelDay?: () => void
  onOpenJobs?: () => void
  /** A job's how-to comic (Jax's breakfast or dinner). */
  onOpenComic?: (id: JobComic['id']) => void
}
