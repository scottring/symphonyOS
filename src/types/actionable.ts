import type { Scope } from '@/lib/scope'

// Actionable Items System Types

export type EntityType = 'calendar_event' | 'routine'
export type ActionableStatus = 'pending' | 'completed' | 'skipped' | 'deferred'
export type CoverageStatus = 'pending' | 'accepted' | 'declined'
export type RoutineVisibility = 'active' | 'reference'
export type TargetUnit = 'minutes' | 'count'

// Recurrence pattern types
// 'weekend' is a WINDOW, not a day: the commitment happens once across
// Saturday and Sunday (and any day off touching them), rather than being
// pinned to one of them and nagging on the other — Scott, 2026-09-20.
export type RecurrenceType = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'specific_days' | 'since_last' | 'weekend'

export type RecurrenceUnit = 'days' | 'weeks' | 'months'

/** Which one in the month: 1st–4th, or -1 for the last. */
export type MonthWeek = 1 | 2 | 3 | 4 | -1

/** A weekday key ('sun'…'sat', as `days` stores them), or 'weekend' — the
 *  Saturday and the Sunday after it, once across the two (the `weekend`
 *  recurrence's window, anchored on that month's nth Saturday). */
export type MonthDayOfWeek = 'weekend' | 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat'

export interface RecurrencePattern {
  type: RecurrenceType
  days?: string[] // For weekly: ['mon', 'wed', 'fri']
  day_of_month?: number // For monthly: 1-31
  // Monthly by position instead of by date ("first weekend", "last Friday").
  // Both set = position wins; day_of_month is ignored. See lib/cadence/monthlyPosition.
  week_of_month?: MonthWeek
  day_of_week?: MonthDayOfWeek
  month_of_year?: number // For yearly: 1-12
  dates?: string[] // For specific_days: ['2025-01-01', '2025-07-04']
  interval?: number // Every N days/weeks/months (e.g., 2 = every other; for since_last: N units after completion)
  unit?: RecurrenceUnit // For since_last: the unit of `interval` (days/weeks/months)
  start_date?: string // Reference date for interval calculations (YYYY-MM-DD); no occurrence before it
  /** Last day it can occur (YYYY-MM-DD, inclusive). Absent = repeats with no end.
   *  "Five weekly sessions" is stored as the fifth session's date. */
  end_date?: string
}

// Database row types
export interface ActionableInstance {
  id: string
  user_id: string
  entity_type: EntityType
  entity_id: string
  date: string // ISO date string (YYYY-MM-DD)
  status: ActionableStatus
  assignee: string | null
  assigned_to_override: string | null // Family member override for this instance
  deferred_to: string | null // ISO timestamp
  /** YYYY-MM-DD this occurrence was chosen for, without a time (Today's main
   *  list). Optional: absent on rows read before the planned_on migration. */
  planned_on?: string | null
  completed_at: string | null
  skipped_at: string | null
  /** Running total toward the routine's target for this date, in target_unit. Null = untracked. */
  progress: number | null
  created_at: string
  updated_at: string
}

export interface InstanceNote {
  id: string
  instance_id: string
  user_id: string
  note: string
  created_at: string
}

export interface CoverageRequest {
  id: string
  instance_id: string
  requested_by: string
  covered_by: string | null
  status: CoverageStatus
  requested_at: string
  responded_at: string | null
}

// Template for auto-generating prep/follow-up tasks
export interface PrepFollowupTemplate {
  id: string // UUID for tracking
  title: string
  defaultScheduleOffset?: 'same_day' | 'day_before' | 'day_after' // Optional, for future use
}

export interface Routine {
  id: string
  user_id: string
  name: string
  description: string | null
  default_assignee: string | null
  assigned_to: string | null // Family member assignment - legacy single
  assigned_to_all: string[] | null // Multi-member assignment
  visibility: RoutineVisibility
  paused_until: string | null // When set, routine auto-resumes after this timestamp
  recurrence_pattern: RecurrencePattern
  time_of_day: string | null // HH:MM:SS format
  times_per_day?: string[] | null // e.g. ['09:00','18:00']; when set, recurs N times/day
  image_url?: string | null // per-exercise image (fidelity B); null in v1
  raw_input: string | null // Original natural language input
  show_on_timeline: boolean // Whether to display on Today view (default true)
  /** The Kiosk switch: false keeps it off the kitchen kiosk and the kids' tablets. Default true. */
  show_on_kiosk?: boolean
  /** "Only on their own tablet" (2026-12-10): off the kitchen kiosk (and its
   *  voice); shown only on the tablets of the people it is for. Default false. */
  own_tablet_only?: boolean
  /** "Show on the week": on the Week's grid of days. Default false — a
   *  routine is Today's, on its days (Scott, 2026-11-08); one given a day
   *  this week shows there regardless. */
  show_on_week?: boolean
  /** Pinned to Today's grid. Default false: a routine is on the day's checklist
   *  unless someone pins it or places it on that day (Scott, 2026-11-09). */
  show_on_day_grid?: boolean
  /** Background: no row on Today, the kitchen kiosk or the kids' tablets. Its
   *  time still counts against the hours open (Scott, 2026-11-09). */
  background?: boolean
  /** "Keep it until it's done" (Scott, 2026-11-11): a missed occurrence
   *  carries onto Today ("from Tue") until ticked off or skipped. Default false. */
  keep_until_done?: boolean
  pin_to_timeline?: boolean // Always show on Today even when "hide daily routines" is on (tracked obligations, e.g. PT exercises)
  /** Daily quantity goal — "read 20 minutes" = 20/'minutes'. Both null = plain checkbox step. */
  target_amount?: number | null
  target_unit?: TargetUnit | null
  context?: 'work' | 'family' | 'personal' | null // Life domain for filtering
  // WHO CAN SEE IT — orthogonal to `context`, and the only column routines RLS
  // reads (2026-06-07_scope_axis.sql:44). A family-tagged routine left at the
  // 'individual' column default is invisible to the rest of the household.
  // DERIVED, never chosen: the rule lives in scopeForDomain (src/lib/scope.ts).
  scope: Scope
  project_id?: string | null // Optional link to the program/project this routine belongs to
  parent_routine_id?: string | null // When set, this routine is a Step of that collection
  step_order?: number | null // Ordering within a parent collection; null sorts last
  location?: string | null // Where the routine happens (e.g. school pickup) — enables directions
  location_place_id?: string | null // Google Place id for the location, when picked from Places
  // Templates for auto-generation of linked tasks
  prep_task_templates?: PrepFollowupTemplate[]
  followup_task_templates?: PrepFollowupTemplate[]
  created_at: string
  updated_at: string
}

/** A routine collection with its ordered Steps attached (derived, not stored). */
export interface RoutineWithSteps extends Routine {
  steps: Routine[]
}

// Defer options based on context
export type DeferOption = {
  label: string
  value: 'tomorrow' | 'next_week' | 'next_occurrence' | 'next_month' | 'custom'
  targetDate?: Date // Pre-calculated for non-custom options
}

// Helper to get defer options based on recurrence
export function getDeferOptions(recurrence?: RecurrencePattern): DeferOption[] {
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  tomorrow.setHours(9, 0, 0, 0) // Default to 9am

  const nextWeek = new Date()
  nextWeek.setDate(nextWeek.getDate() + 7)
  nextWeek.setHours(9, 0, 0, 0)

  const nextMonth = new Date()
  nextMonth.setMonth(nextMonth.getMonth() + 1)
  nextMonth.setHours(9, 0, 0, 0)

  // Base options available for all types
  const baseOptions: DeferOption[] = [
    { label: 'Tomorrow', value: 'tomorrow', targetDate: tomorrow },
  ]

  if (!recurrence || recurrence.type === 'daily') {
    // Daily or no recurrence: Tomorrow, Custom
    return [
      ...baseOptions,
      { label: 'Custom...', value: 'custom' },
    ]
  }

  if (recurrence.type === 'weekly') {
    // Weekly: Tomorrow, Next week, Custom
    return [
      ...baseOptions,
      { label: 'Next week', value: 'next_week', targetDate: nextWeek },
      { label: 'Custom...', value: 'custom' },
    ]
  }

  if (recurrence.type === 'monthly') {
    // Monthly: Tomorrow, Next month, Custom
    return [
      ...baseOptions,
      { label: 'Next month', value: 'next_month', targetDate: nextMonth },
      { label: 'Custom...', value: 'custom' },
    ]
  }

  if (recurrence.type === 'quarterly') {
    // Quarterly: Tomorrow, Next quarter, Custom
    const nextQuarter = new Date()
    nextQuarter.setMonth(nextQuarter.getMonth() + 3)
    nextQuarter.setHours(9, 0, 0, 0)
    return [
      ...baseOptions,
      { label: 'Next quarter', value: 'next_month', targetDate: nextQuarter },
      { label: 'Custom...', value: 'custom' },
    ]
  }

  if (recurrence.type === 'yearly') {
    // Yearly: Tomorrow, Next year, Custom
    const nextYear = new Date()
    nextYear.setFullYear(nextYear.getFullYear() + 1)
    nextYear.setHours(9, 0, 0, 0)
    return [
      ...baseOptions,
      { label: 'Next year', value: 'next_month', targetDate: nextYear },
      { label: 'Custom...', value: 'custom' },
    ]
  }

  if (recurrence.type === 'specific_days') {
    // Specific days: Tomorrow, Next occurrence, Custom
    // Next occurrence would need to be calculated based on the dates array
    return [
      ...baseOptions,
      { label: 'Next occurrence', value: 'next_occurrence' },
      { label: 'Custom...', value: 'custom' },
    ]
  }

  return baseOptions
}

// For calendar events without RRULE parsing, use simplified options
export function getCalendarEventDeferOptions(): DeferOption[] {
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  tomorrow.setHours(9, 0, 0, 0)

  const nextWeek = new Date()
  nextWeek.setDate(nextWeek.getDate() + 7)
  nextWeek.setHours(9, 0, 0, 0)

  return [
    { label: 'Tomorrow', value: 'tomorrow', targetDate: tomorrow },
    { label: 'Next week', value: 'next_week', targetDate: nextWeek },
    { label: 'Custom...', value: 'custom' },
  ]
}
