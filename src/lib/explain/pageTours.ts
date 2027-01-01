// src/lib/explain/pageTours.ts
//
// "What is this page?": the page's own tour, written here beside the pages.
// Each note is about one marked part and is shown only when that part is on
// screen, so a note can never land on something else. (Symphony wrote these
// tours until 2026-10-13; twice a note described a part that was not on
// screen and pointed at whatever was nearest — Scott chose page-written
// tours.) Questions typed or spoken to Symphony still get its own answers.

import type { ShowStep } from './steps'
import { findTarget, findTargetMatching } from './targets'
import { guideKey } from './pageGuides'

export interface TourPart {
  /** A target id ("period", "region:Inbox"), or a pattern for a region named by what it says. */
  target: string | RegExp
  title: string
  text: string
}

export const PAGE_TOURS: Record<string, TourPart[]> = {
  week: [
    { target: 'region:The days', title: 'The days', text: 'A card for each day: its events, its tasks, whose each is, and dinner. Tick a task to finish it; tap anything to open it.' },
    { target: 'region:This week\'s list', title: 'This week’s list', text: 'Tasks for this week with no day yet. Open one to give it a day, or tell Symphony when.' },
  ],
  today: [
    { target: /^region:To do$/, title: 'To do', text: 'Today’s tasks and routines, with whose each is. Tick one to finish it; the crossed-out eye hides one for today on this device only.' },
    { target: 'region:On the calendar', title: 'On the calendar', text: 'Calendar events only, with dinner and the kids’ specials.' },
  ],
  later: [
    { target: 'region:Not decided yet', title: 'Not decided yet', text: 'Just written down and not placed yet. Do today puts one on today; ⋯ offers Tomorrow, This week and Delete.' },
    { target: 'region:On a date', title: 'On a date', text: 'What has a day further off. It moves to This week by itself when the day comes near.' },
    { target: 'region:Later, no date', title: 'Later, no date', text: 'Set aside until you want it.' },
  ],
  // Inbox, Routines and Meals mark only their masthead and a few sections, so
  // their tours are short; the guide (pageGuides.ts) carries the rest.
  inbox: [
    { target: 'page-title', title: 'Inbox', text: 'What you captured and have not decided about yet. Each row offers Today, This week and Later; its ⋯ menu has more times, Send to a note or calendar, the Space and Delete. List and Focus at the foot switch between every row and one at a time; Select acts on several together.' },
    { target: 'region:Needs re-filing', title: 'Needs re-filing', text: 'Captures whose area does not match who can see them. Choose the right area to file each one.' },
    { target: 'region:Waiting on', title: 'Waiting on', text: 'Things you did your part on and are waiting to hear back about.' },
    { target: 'region:Expired', title: 'Expired', text: 'Older unfinished work, folded away until you open it.' },
  ],
  routines: [
    { target: 'page-title', title: 'Routines', text: 'The picture of what your household does again and again, shown as this week’s occurrences. The arrows beside “Our rhythm” step between weeks; Change our routines starts a conversation, New routine writes one in plain words.' },
    { target: 'rhythm-sentence', title: 'The week in a sentence', text: 'One plain sentence about how the rhythm stands this week.' },
    { target: 'region:Every day', title: 'Every day', text: 'The routines that happen daily. Tap one to open it.' },
    { target: 'region:The week', title: 'The week', text: 'A column per day and a band per time of day (Morning, Afternoon, Evening, Any time), each cell listing that day’s occurrences with their time and who carries them. Tap one to open it, or drag it onto another day.' },
    { target: 'region:No day yet', title: 'No day yet', text: 'Routines with no day chosen yet.' },
  ],
  meals: [
    { target: 'page-title', title: 'Meals', text: 'A week of eating and the recipes you cook; Plan and Recipes switch between them. On Plan, each day has a Breakfast, Lunch and Dinner slot to fill from a recipe, a typed name or last night’s leftovers; Build shopping list gathers the week’s ingredients. On Recipes, + adds one and the filters narrow the shelf.' },
  ],
}

/** The tour key(s) for what is on screen: the page's own, or the mode it is in. */
function tourKeys(page: string, root?: ParentNode): string[] {
  const key = guideKey(page, root)
  const step = (root ?? document).querySelector?.('[data-explain-guide]')?.getAttribute('data-explain-step')
  return step ? [key, `${key}:${step}`] : [key]
}

/** The page's tour: only the parts on screen now, each at most once. */
export function tourFor(page: string, root?: ParentNode): ShowStep[] {
  const seen = new Set<Element>()
  const out: ShowStep[] = []
  for (const part of tourKeys(page, root).flatMap((k) => PAGE_TOURS[k] ?? [])) {
    const hit = typeof part.target === 'string'
      ? (() => { const el = findTarget(part.target, root); return el ? { id: part.target, el } : null })()
      : findTargetMatching(part.target, root)
    if (!hit || seen.has(hit.el)) continue
    seen.add(hit.el)
    out.push({ targets: [hit.id], title: part.title, text: part.text })
  }
  return out
}
