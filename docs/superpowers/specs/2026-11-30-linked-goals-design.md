# Linked goals across horizons (optional)

Scott, 2026-11-29 (reverses part of the 2026-11-04 "paper-style horizons" call,
which made the sheet above read-only and dropped every "For" tie).
Mockup approved 2026-11-30: https://claude.ai/artifact/B5rKx8cAo74Y4hsgTfBycF

## Intent

On every level, a goal or task may be *affiliated* with one item on the level
above: a November goal with a Fall goal, a Fall goal with a 2026 goal, a week
task with a November goal. It stays an item of its own period, in its own
words. The link only organises the list: this period's items gather under the
item above they are for. Entirely optional: with nothing linked the pages look
exactly as they do now.

## What the person sees

- **Sheet above (left fold)** on Season, Month and Week: each open row is a
  toggle. Tap one to select it ("For this"); tap again (or the chip's ×) to
  stop. A row with linked items says "2 November goals" / "1 task this week".
- **Write line**: while a row above is selected, a chip "For Fall: …" sits on
  the line, and every line written is linked to it.
- **This period's list**: linked items gather under a small heading
  "For Fall: Scott identifies family activities for fall", in the order of the
  sheet above; unlinked items follow under "Not linked" (no heading when
  nothing is linked). Drag still orders within a group.
- **Row link control**: a quiet link button on each open row (hover on desk,
  always on touch) opens a short menu: the items above to link to, and
  "Unlink" when linked.
- **Week**: the "Sometime this week" tray groups the same way; a task on a day
  keeps its place and shows one quiet line "for Plan music lessons for the kids".
- **Today**: a task linked to a month goal shows that same quiet line.
- Year has nothing above it to link to (last year's sheet stays read-only).

## More than one (Scott, 2026-11-30)

A line may be for several items above ("Set up a weekly chore chart" for both
"Chore system running for the kids" and "Create kids chore chart"). Scott
chose **under each**: the line shows in every group it is for — the same item,
so ticking it done anywhere is done everywhere — and counts on each item above.
- The sheet above takes several taps; the chip reads "For Fall: A + B" (or
  "For 3 Fall goals"). The first tapped is the line's first link.
- The row's link button is a checklist (tick / untick), and stays open while
  ticking.
- Data: one additive column, `tasks.also_for uuid[] not null default '{}'`
  (migration `20261130090000_task_also_for.sql`). The first link stays in
  source_id / goal_id, so every older reader keeps working; the rest go in
  also_for. Unticking the first promotes the next. The tasks table's RLS
  covers it; readers name only ids they can see. No FK (arrays cannot), so a
  gone item is simply not shown.
- Today's quiet line names each: "A · B".

## Data

The first link uses fields that already exist, and `planNodes` already derives it:
- Season → year goal: `tasks.goal_id`.
- Month → season item: `tasks.source_id` (legacy `supports_goal_task_id`,
  `goal_task_id` still read).
- Week → month item: `tasks.source_id` (legacy `goal_task_id`).
Writes go through the existing `moveUnderPatch` (connections.ts), which clears
stale legacy fields and returns an undo patch. New lines are created with the
link fields set. An item carried from the level above (the same record on both
lists) shows under itself and offers no Unlink.

## Calls made (not Scott's)

- Linked groups replace life-area headings on a list where anything is linked;
  area headings stay when nothing is.
- Only *open* items above can be selected or linked to.
- The link control is on the row, not in the task panel.

## Approaches considered

1. Select above, write under it, plus a per-row link menu (chosen; matches the
   mockup and Scott's own words "select … and add …").
2. Bring back the old "For" dropdown on the add box: hidden, one more control
   on every write, and it was the thing Scott removed.
3. Drag lines onto the sheet above: no touch story, and the fold is a reading
   surface that a drag target would crowd.

## Build order

1. Shared: `AboveSheet` selectable rows + counts; `WriteLine` "for" chip;
   `LinkMenu` row control.
2. Season and Month (ConstellationPage): selection, create-with-link, grouping,
   row menu, help text.
3. Week (WeekViewV2/WeekCanvas): same on the tray; "for" line on day rows.
4. Today: "for" line.
5. Tests for grouping, create-with-link and unlink; visual check desk + phone.
