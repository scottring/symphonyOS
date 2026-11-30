-- Linked goals, more than one (Scott, 2026-11-30): a goal or task may be for
-- several items on the level above ("Set up a weekly chore chart" for both
-- "Chore system running for the kids" and "Create kids chore chart").
--
-- The first link stays where it always was (source_id for a month or week
-- line, goal_id for a season line), so every reader of those fields keeps
-- working. `also_for` holds the rest: ids of tasks (or, for a season line,
-- goals) one level up. Readers name only the ones they can see, as with
-- source_id, so a link to something private never leaks its title. No FK
-- (arrays cannot carry one): an id whose item is gone is simply not shown.
-- The tasks table's own RLS covers the column.

alter table public.tasks
  add column if not exists also_for uuid[] not null default '{}';

comment on column public.tasks.also_for is
  'Linked goals: further items one level up this line is also for (the first is source_id, or goal_id for a season line).';
