// src/components/wall-v2/wallLanes.ts
//
// Who an item on the wall belongs to. (The file is named for the person lanes
// it used to feed; the lanes and the timeline board are retired, and these two
// rules are what the live wall still reads.)

import type { TimelineItem } from '@/types/timeline';
import type { FamilyMember } from '@/types/family';
import { attributeEvent, HOUSEHOLD_ID } from './wallEventAttribution';

/**
 * Who an item belongs to.
 *
 * Events go through attribution (calendar ownership, then a name in the title)
 * because nothing upstream assigns them.
 *
 * Tasks and routines are honoured ONLY when they carry an assignee. An
 * unassigned one used to fall to the household lane so that nothing was lost
 * when Keep Moving went — but that put "clean the mould out of the washing
 * machine" in the wall's largest type, speaking for the whole family. The
 * household lane is for shared COMMITMENTS ("Dinner at Grandma's", "Trash
 * day"), not for the chore backlog. Open tasks are still represented: the
 * at-a-glance card counts them ("N tasks open — M due today"), which is the
 * right altitude for a chore.
 */
export function ownersOf(item: TimelineItem, members: FamilyMember[]): string[] {
  if (item.type === 'event') {
    return attributeEvent(
      {
        title: item.title,
        calendar_id: item.originalEvent?.calendar_id,
        calendarId: item.originalEvent?.calendarId,
      },
      members,
      item.assignedTo,
    );
  }
  // Routine items carry every owner (routineToTimelineItem -> routineOwners).
  // assignedTo is the legacy single column and stays the fallback for item
  // types that do not populate owners yet.
  if (item.owners && item.owners.length > 0) return [...item.owners];
  return item.assignedTo ? [item.assignedTo] : [];
}

/**
 * Which row draws an item.
 *
 * The lanes' rule (`ownersOf`) drops an unassigned task or routine on the
 * floor, so that a chore can never headline a person in the wall's largest
 * type. A board row is not a headline — every bar is the same size — so the
 * rule that protects a lane just empties a board. So here:
 *
 *  - An unassigned task or routine falls to the household row rather than
 *    vanishing. An EVENT that matched nobody does not: `attributeEvent`
 *    returns [] only for calendars deliberately kept off the wall (holidays,
 *    the meal calendar the dinner card already draws), and resurrecting those
 *    would undo a decision, not fix a gap.
 */
export function boardOwnersOf(item: TimelineItem, members: FamilyMember[]): string[] {
  const owners = ownersOf(item, members);
  if (owners.length > 0) return owners;
  return item.type === 'event' ? [] : [HOUSEHOLD_ID];
}
