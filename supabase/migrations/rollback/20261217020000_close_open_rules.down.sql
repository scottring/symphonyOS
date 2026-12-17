-- Deliberately not a true undo: the old rules were the hole. If something legitimate broke,
-- give that one thing its own rule. Privileges as they were, rows still protected:
grant select, insert, update, delete on public.household_invitations, public.email_action_items, public.daily_briefs to anon;
