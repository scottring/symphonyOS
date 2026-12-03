-- Family lists are shared with the household (Scott, 2026-12-03).
--
-- A list marked visibility = 'family' is visible to everyone in the owner's
-- household, and they can add, tick off, edit and remove its items. The list
-- itself (name, icon, sharing) stays the owner's to change or delete.
-- 'self' lists stay private to their owner.
--
-- 020_lists_family_sharing.sql meant to do this but never reached production,
-- and its household check predates household_members. useLists already asks
-- for "own or family" lists and drops any whose hidden_from holds the viewer's
-- auth user id; the policies below match that, so the app needs no change.
--
-- Also closes a gap: the old insert policy only checked user_id, so anyone
-- could add an item to any list whose id they knew. Now the list must be
-- theirs or shared with them.

-- Can the signed-in person use this list (own, or family-shared with them)?
create or replace function public.can_use_list(p_list_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from lists l
    where l.id = p_list_id
      and (
        l.user_id = auth.uid()
        or (
          l.visibility = 'family'
          and users_share_household(auth.uid(), l.user_id)
          and not (auth.uid()::text = any(coalesce(l.hidden_from, '{}')))
        )
      )
  );
$$;

revoke all on function public.can_use_list(uuid) from public, anon;
grant execute on function public.can_use_list(uuid) to authenticated;

-- LISTS: read own + family-shared. Insert/update/delete stay owner-only.
drop policy if exists "Users can view own lists" on public.lists;
drop policy if exists "Users can view own and family-shared lists" on public.lists;
create policy "Users can view own and family-shared lists" on public.lists
  for select using (
    auth.uid() = user_id
    or (
      visibility = 'family'
      and users_share_household(auth.uid(), user_id)
      and not (auth.uid()::text = any(coalesce(hidden_from, '{}')))
    )
  );

-- LIST_ITEMS: anyone who can use the list can read and change its items.
drop policy if exists "Users can view own list items" on public.list_items;
drop policy if exists "Users can view items in accessible lists" on public.list_items;
create policy "Users can view items in accessible lists" on public.list_items
  for select using (auth.uid() = user_id or public.can_use_list(list_id));

drop policy if exists "Users can create own list items" on public.list_items;
drop policy if exists "Users can add items to accessible lists" on public.list_items;
create policy "Users can add items to accessible lists" on public.list_items
  for insert with check (auth.uid() = user_id and public.can_use_list(list_id));

drop policy if exists "Users can update own list items" on public.list_items;
drop policy if exists "Users can update items in accessible lists" on public.list_items;
create policy "Users can update items in accessible lists" on public.list_items
  for update
  using (auth.uid() = user_id or public.can_use_list(list_id))
  with check (public.can_use_list(list_id));

drop policy if exists "Users can delete own list items" on public.list_items;
drop policy if exists "Users can delete items in accessible lists" on public.list_items;
create policy "Users can delete items in accessible lists" on public.list_items
  for delete using (auth.uid() = user_id or public.can_use_list(list_id));
