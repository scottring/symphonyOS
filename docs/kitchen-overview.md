# Kitchen Overview

The left list shows open household work and school items. Filtering by person or hiding a row leaves appointments on the right and the underlying lists unchanged. The count is the number of visible rows. Hiding has no effect on assignments, reminders or completion.

- **Hide** removes one row for the local day. **Undo** brings it straight back.
- Tap the hidden count to review all currently hidden rows, across people. **Show** restores a row and clears its preference. Completed or unavailable rows leave this list too.
- Single household tasks and routines offer **Keep hidden** in review. After a second hide on a different day within 30 days, the board offers that choice directly. Ignoring it only hides today's row. School items and grouped rows are limited to today.
- The browser remembers choices for this account on this display. People sharing the screen share these choices. The sample preview has separate storage and uses the real local day even when the sample calendar is frozen. If storage is unavailable, changes last for this view only.

## Learning boundary

The visibility module matches source IDs and assignee IDs on rows already allowed on the board. It saves the latest hide date, a repeat flag and explicit keep choice. No titles, names or activity log are needed. A reassigned item gets a different key. Unconfirmed signals older than 30 days drop out on the next change. Clearing browser data resets preferences.

Hermes is not connected. A future assistant could use the same repeat signal to propose a display preference. Only a person can confirm it. Keep this separate from scheduling and task writes.

## Preview check

On the sample morning board, hide a chore, refresh, open the hidden count and choose Show. Verify the owner and calendar stayed the same. The TownHome tests simulate separate days, changed assignees and separate accounts. Look for fewer repeated hides without overlooked responsibilities before expanding this behavior.
