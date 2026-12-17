import type { SessionHorizon } from '@/hooks/usePlanningSession'

export type GuideLevel = 'day' | 'week'

// Duplicated in supabase/functions/symphony-agent/guideMode.ts (Deno cannot
// import src/). Keep the two unions identical.
export type StepWrite =
  | 'review'
  | 'triage'
  | 'commit'
  | 'place'
  | 'inbox'
  | 'plan_add'
  | 'note'
  | 'area'
  | 'event'
  | 'scratchpad'
  | 'none'

/** What a step opens on the page (planning on the page, 2026-11-04): the
 *  sheet above (`above`), this period's calendar (`calendar`), the write line
 *  focused (`write`), or the sheet above turned to the period before with its
 *  choices (`look`, which opens the sheet above). Read by PaperFold's `drive`;
 *  nothing is remembered. */
export interface StepDrives {
  above?: boolean
  calendar?: boolean
  write?: boolean
  look?: boolean
}

export interface GuideStep {
  id: string
  title: string
  minutes: number
  why: string
  you: string
  guide: string
  more: string
  writes: StepWrite[]
  choosing?: true
  /** The parts of the page this step opens. None: the page as it is. */
  drives?: StepDrives
  /** Where the step's tooltip points: the element on the page marked
   *  `data-guide-anchor="<at>"`, the step's permanent home on the everyday
   *  page (planning as tooltips, 2026-11-04: no step has a card of its own).
   *  Missing on the page, the tooltip points at `fallback`, else the page
   *  title (`title`). */
  at: GuideAnchor
  /** Where it points when its own home is not on the page (Today's look
   *  back with no leftovers: the week's fold). */
  fallback?: GuideAnchor
}

/** The places on the everyday pages a step's tooltip can point at. */
export type GuideAnchor =
  | 'left' | 'right' | 'write' | 'list' | 'title' | 'leftovers' | 'day' | 'energy'
  | 'routines' | 'inbox' | 'dinner' | 'family' | 'menu' | 'ideal-week' | 'vision'
  | 'landscape' | 'areas' | 'wild-cards'

export const HORIZON_OF: Record<GuideLevel, SessionHorizon> = {
  day: 'daily',
  week: 'weekly',
}

const DAY: readonly GuideStep[] = [
  {
    id: 'look-back',
    at: 'leftovers',
    // No leftovers: the week's fold beside the day, not the page title.
    fallback: 'left',
    title: 'Look back at {before}',
    minutes: 2,
    why: 'Catch anything {before} left unfinished.',
    // Task 4 (Scott, 2026-11-04): what was left goes back where it came
    // from, the week sheet beside the day, first and marked with its day.
    you: 'Leftovers are at the top of the week sheet on the left, marked with their day. Tap + to plan one for {day}, or leave it on the week.',
    guide: 'Shows what\'s left and moves it where you say.',
    more: 'An item that slips off the end of a busy day does not announce itself. A quick look puts it in front of you while it still matters. Then it gets a deliberate answer instead of resurfacing days later.',
    // The day's "win" is dropped for now (fix round 1): nothing writes a
    // review of the day before. A + plans a leftover for the day.
    writes: ['place'],
    // The week opens beside the day: the leftovers are first on it.
    drives: { above: true },
  },
  {
    id: 'calendar',
    at: 'day',
    title: '{Day}\'s calendar',
    minutes: 2,
    why: 'See where {day}\'s free time is.',
    you: 'The timeline shows {day}\'s fixed appointments. The gaps between them are the time you actually have.',
    guide: 'Shows the day as a timeline.',
    more: 'The gaps between fixed things are the only time you really have. Seeing the day laid out shows how much room there is between commitments. That is easier to judge before anything is placed in it.',
    writes: ['none'],
  },
  {
    id: 'energy',
    at: 'energy',
    title: 'Energy',
    minutes: 1,
    why: 'Choose work that fits how you\'ll feel.',
    // Asked in the tooltip itself (Task 4): Low · Medium · High.
    you: 'Pick low, medium or high below. It\'s only a note beside the day; nothing else changes.',
    guide: 'Notes it beside the day. Nothing else changes.',
    more: 'The same task feels different depending on how rested you are. Saying plainly how the day ahead feels lets the choices that follow be honest ones. Nothing is decided by it; it is just a note beside the day.',
    writes: ['note'],
  },
  {
    id: 'pick',
    at: 'left',
    title: 'Pick 3 to 5',
    minutes: 5,
    why: 'A few real priorities beat a long hopeful list.',
    you: 'The week sheet is on the left. Tap + on the tasks that fit {day}\'s free time, or drag one onto the timeline. Aim for 3 to 5.',
    guide: 'Places each where you say and counts toward 5.',
    more: 'A long list leaves you deciding all day what to do next. A few chosen items each have a place, and the rest can wait without nagging. The count is a guide you can see, not a limit that is enforced.',
    writes: ['place'],
    // The week opens beside the day: + on three to five (the prototype's Pick).
    drives: { above: true },
    choosing: true,
  },
  {
    id: 'habits',
    at: 'routines',
    title: 'Habits',
    minutes: 1,
    why: 'Small routines are the first thing to slip.',
    you: 'Glance at {day}\'s routines on the week sheet. Nothing to decide here; tick them off as you go.',
    guide: 'Lists the day\'s routines to tick off as you go.',
    more: 'Small routines rarely feel urgent, so they tend to drop first. A glance at them while the day is still ahead is often enough to keep them from slipping. They are only listed here, never added for you.',
    writes: ['none'],
    drives: { above: true },
  },
]

const WEEK: readonly GuideStep[] = [
  {
    id: 'look-back',
    at: 'left',
    title: 'Look back at last week',
    minutes: 15,
    why: 'Close out last week before planning this one.',
    you: 'Write what went well and what didn\'t. Then decide each unfinished task: Done (it finished, just wasn\'t checked off), Next week (carry it forward), Later (not now), or Let go (not ever). Nothing carries over unless you choose it.',
    guide: 'Goes through last week\'s open items one at a time and records your call.',
    more: 'Open items from last week tend to ride along unexamined and make the new week feel heavy before it starts. Deciding what happens to each one means it either gets a place or is released. Naming what went well first keeps the look back from feeling like a list of failures.',
    writes: ['review', 'triage'],
    drives: { above: true, look: true },
  },
  {
    id: 'calendar',
    at: 'day',
    title: 'Calendar check',
    minutes: 10,
    why: 'See how full the week already is before adding to it.',
    you: 'Walk each day\'s events. Fix clashes and tight changeovers now, and add anything that\'s missing.',
    guide: 'Points out overlaps and back-to-back moves. You decide what changes.',
    more: 'A busy week has less room than an empty one, and that should set how much you take on. Clashes and tight changeovers are cheap to fix before the week begins and cost a scramble once the day arrives. You decide what changes; the guide only points out what it sees.',
    writes: ['place'],
  },
  {
    id: 'later',
    at: 'left',
    title: 'Look through Later',
    minutes: 5,
    why: 'Pull in what is ready, and leave the rest.',
    you: 'Later is on the left. Tap + on anything that belongs to this week. The rest stays where it is.',
    guide: 'Opens Later beside the week.',
    more: 'Things put off tend to stay put off until somebody looks. A short look once a week is enough to catch what has become ready.',
    writes: ['none'],
    drives: { above: true },
  },
  {
    id: 'inbox',
    at: 'inbox',
    title: 'Clear the inbox',
    minutes: 10,
    why: 'Nothing hidden should surprise you mid-week.',
    you: 'Open the Inbox and give each capture an answer: this week, a date, Later, or delete.',
    guide: 'Shows each Inbox item and files it where you say.',
    more: 'Captures made in a hurry sit in the Inbox until they matter too late. Giving each one a quick answer keeps the pile from growing into something you avoid. Each is either this week, later, or gone.',
    writes: ['inbox'],
  },
  {
    id: 'choose',
    at: 'write',
    title: 'Choose this week\'s tasks',
    minutes: 15,
    why: 'A short list gets done. About 15 is the limit.',
    you: 'Write tasks with + Add to week; they land in Sometime this week. Drag one onto a day, or leave it for whenever this week. Later stays on the left.',
    guide: 'Puts each on this week and counts toward 15.',
    more: 'A week has only so many open hours once everything fixed is counted. A short list that fits is more useful than a long one that mostly rolls into next week. The rest can wait in Later.',
    writes: ['commit', 'place'],
    drives: { above: true, write: true },
    choosing: true,
  },
  {
    id: 'ops',
    at: 'dinner',
    title: 'Meals, workouts and the weekend',
    minutes: 10,
    why: 'The routine parts of the week decide how it feels.',
    you: 'Plan the dinners, put workouts and bedtimes on their days, and decide what the weekend is for.',
    guide: 'Puts workouts on their days and keeps your weekend note.',
    more: 'The ordinary structure of the week decides how it feels more than any single task. Settling the repeating pieces once saves a lot of small decisions later. The weekend is worth a line of its own so it does not get filled by accident.',
    writes: ['place', 'note'],
  },
  {
    id: 'family',
    at: 'family',
    title: 'Tell the family',
    minutes: 5,
    why: 'Everyone should know the week before it starts.',
    you: 'Write what the family needs to know on the wall, then talk it through at dinner.',
    guide: 'Posts what you say to mention on the wall for the week.',
    more: 'A plan that only one person has seen tends to surprise everyone else. Putting the week where the household can see it lets others plan around it too. Talking it through together turns it from your plan into the family\'s.',
    writes: ['scratchpad'],
  },
]

export const GUIDE_STEPS: Record<GuideLevel, readonly GuideStep[]> = { day: DAY, week: WEEK }

/** The words a step's title, why and you name (Scott, 2026-11-05: the
 *  tooltips say "October", not "last month"): `{this}` the period planned,
 *  `{prev}` the one before, `{above}` the level above, `{month}` the week's
 *  month, `{day}`/`{Day}`/`{before}` the day planned and the one before it. */
export type StepWords = Readonly<Record<string, string>>

/** A step's text with its words filled in; an unknown word stays as written. */
export function wordsIn(text: string, words?: StepWords): string {
  return words ? text.replace(/\{(\w+)\}/g, (m, k: string) => words[k] ?? m) : text
}

/** The step with its words filled in, everywhere it is shown. */
export function stepIn(step: GuideStep, words?: StepWords): GuideStep {
  if (!words) return step
  return { ...step, title: wordsIn(step.title, words), why: wordsIn(step.why, words), you: wordsIn(step.you, words), guide: wordsIn(step.guide, words), more: wordsIn(step.more, words) }
}

export function stepsFor(level: GuideLevel): readonly GuideStep[] {
  return GUIDE_STEPS[level]
}

export function choosingStep(level: GuideLevel): GuideStep {
  const step = GUIDE_STEPS[level].find(s => s.choosing)
  if (!step) throw new Error(`No choosing step for level ${level}`)
  return step
}
