// src/lib/explain/pageGuides.ts
//
// What each page is for and what its parts do, in plain words, so Symphony
// can explain the page it is showing. Written here, beside the pages, so a
// change to a page changes its guide in the same commit. The conversation
// adds the person's own items and counts from the page snapshot.

import type { WorkspaceContext } from '@/lib/workspace/context'
import { collectTargets } from './targets'

export const PAGE_GUIDES: Record<string, string> = {
  week:
    'Week is for seeing what is on and when. ' +
    'The path across the top has the week\'s seven days, each with how many things it holds; tap one to go to that day\'s card. The arrows beside the dates step to the previous or next week, and This week comes back. ' +
    'Under "The days" each day has a card with its events, its tasks, whose each is, and dinner. Routines show only when they are set to show on the week or were given that day. ' +
    '"This week\'s list" holds the tasks for this week with no day yet. ' +
    'Tick a task to finish it; tap anything to open it. ' +
    'To move something, open it, or tell Symphony in Chat.',
  today:
    'Today is for doing: what you are doing today, with what you need to do it. ' +
    'The top says what is happening now or next; the arrows beside the date step between days. ' +
    'Talk through the day opens the day with a conversation beside it, for planning or changing it by talking. ' +
    '"To do" lists today\'s tasks and routines with whose each is; the Everyone menu narrows it to one person. Tick one to finish it. The crossed-out eye hides one for today on this device only, without changing the work. Late things sit under "Late", and dated work coming soon is folded below. ' +
    '"On the calendar", at the right, is for calendar events only, with dinner and the kids\' specials. ' +
    'Open any item to see its notes, people, links and places, or to move it to another day.',
  later:
    'Later is the one list of everything that isn\'t today or this week. It is for looking, not doing, and nothing on it is counted or chased. ' +
    '"Not decided yet" holds what was just written down and not placed yet, "On a date" what has a day further off, and "Later, no date" everything else. ' +
    'Each row has Do today beside it; its ⋯ menu offers Tomorrow, This week and Delete. Tick one to finish it, tap its title to open it. ' +
    'The search box finds one by its words.',
  inbox:
    'Inbox holds what you captured and have not decided about yet; the line under the title counts the items to triage. ' +
    'Each row is one capture with Today, This week and Later beside it; its ⋯ menu offers more times, Send to a note or to calendar, the Space (Work, Family, Personal, Unsorted) and Delete. ' +
    'List and Focus at the foot of the title switch between every row at once and one capture at a time; Select turns on checkboxes, and the bar that appears moves, files or deletes several together. ' +
    '"Needs re-filing" lists captures whose area does not match who can see them; "Waiting on" holds things you did your part on and are waiting to hear back about; "Expired" holds older unfinished work. ' +
    'Tap a row to open it. "Inbox zero" means nothing is waiting for a decision.',
  routines:
    'Routines is the picture of what your household does again and again: the repeating patterns, shown as this week\'s occurrences. ' +
    'The arrows beside "Our rhythm" step to the previous or next week; one plain sentence about the rhythm sits under the title. ' +
    '"Every day" holds the routines that happen daily; the grid below has a column per day and a band per time of day (Morning, Afternoon, Evening, Any time), each cell listing that day\'s occurrences with their time and who carries them; a crossed-out one is skipped this week. ' +
    '"Each month" holds the less frequent ones, "No day yet" the ones with no day chosen, and "Not showing" the ones resting or switched off. ' +
    'Tap an occurrence to open its routine, or drag it onto another day. ' +
    'Change our routines starts a conversation in which Symphony reads the week and asks what is changing; New routine writes one in plain words.',
  meals:
    'Meals plans a week of eating and keeps the recipes you cook; the Plan and Recipes tabs under the title switch between them. ' +
    'On Plan the title is the week, the arrows beside "Meals" step between weeks, and each day card has a Breakfast, Lunch and Dinner slot: an empty one offers Pick recipe, Type name, Add for one person… or Leftovers from last night; a filled one\'s ⋯ menu offers Change recipe, Clear and, for a dinner, → Lunch tomorrow. ' +
    'Preferences holds how your family eats, Build shopping list gathers the week\'s ingredients, and the chat beside the week (on a phone, the chat button) plans with Symphony. ' +
    'On Recipes, "Memory shelf" counts what is saved; the + adds a recipe by finding one, pasting a URL or manual entry, the search box searches titles, tags and ingredients, and the row of filters (All, Quick, Both kids will eat, Never cooked, Prep-friendly) narrows the shelf. ' +
    'Tap a recipe card to open it.',
}

export const EXPLAIN_LABEL = 'What is this page?'
export const EXPLAIN_MESSAGE = 'What is this page, and how do I use it? Show me on the page.'

export function hasPageGuide(page: string): boolean {
  return page in PAGE_GUIDES
}

// Every guide names parts a page may not be showing right now. A note about
// "Still to place" once landed on the Planning view switch because the shelf
// was not on screen (Scott, 2026-10-13).
const POINT_RULE =
  ' Point each note only at the part it is about. A part named here that is not among the targets is not on screen: leave it out, never point its note at another part.'

/** A page in a different mode (Week's planning session) names its own guide. */
export function guideKey(page: string, root?: ParentNode): string {
  const marked = (root ?? document).querySelector?.('[data-explain-guide]')?.getAttribute('data-explain-guide')
  return marked && marked in PAGE_GUIDES ? marked : page
}

/** The snapshot for a turn, with the page's guide and what is on screen now. */
export function explainContext(ctx: WorkspaceContext, root?: ParentNode): WorkspaceContext {
  if (!PAGE_GUIDES[ctx.page] || typeof document === 'undefined') return ctx
  return { ...ctx, guide: PAGE_GUIDES[guideKey(ctx.page, root)] + POINT_RULE, targets: collectTargets(root) }
}
