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

## Today on personal devices (preview)

The illustrated web Today and the iPhone Today screens put timed and flexible responsibilities together, name the owners, and keep calendar events visible when narrowing the list. The iPhone Town screen uses its existing people menu. Older classic layouts can still differ. Background routines and calendar permissions retain their existing rules.

The web browser and the iOS app each keep a separate per-account preference on the device. The kitchen has its own storage. Repeated hides on different days within 30 days can prompt a suggestion. Show clears the preference. No sync or assistant calls are involved. A hide leaves completion, assignment and scheduling untouched.

In development, open `/today-preview` for a sample household. Filter to one person and check the calendar still shows both events. Hide a chore, reload and restore it. Check it off, expand the finished section and undo. On iPhone, also verify at large text sizes and check that a reassigned chore reappears.

On Today, the unassigned shortcut counts visible open tasks and chores without owners, excluding personal and work items. It filters the list, leaving appointments in place. Show all returns to the full list. The most recent confirmed checkmark offers a brief Undo before folding into finished work. The web list tracks skipped items separately. iPhone Town task rows retain their existing completion and undo controls.
