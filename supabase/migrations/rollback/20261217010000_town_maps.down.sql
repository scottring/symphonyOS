drop table if exists public.town_maps;
drop function if exists public.town_maps_touch();
notify pgrst, 'reload schema';
