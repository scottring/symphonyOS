-- Which room of the town a task hangs in ("kitchen", "bills"), so every screen shows it in the same
-- place. It rides on the task itself, so the task's own row rules decide who sees it: nothing new to
-- share and no new policy. The rooms are named in the apps; the database only keeps the shape sane.
alter table public.tasks add column if not exists place text;
alter table public.tasks drop constraint if exists tasks_place_shape;
alter table public.tasks add constraint tasks_place_shape check (place is null or place ~ '^[a-z]{2,12}$');
comment on column public.tasks.place is 'Room of the town it hangs in (TownMap / src/lib/town); null = no place yet';
