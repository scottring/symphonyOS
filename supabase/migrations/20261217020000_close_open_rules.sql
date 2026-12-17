-- Three rules let anyone holding the website's public key past the door (found 2026-12-16):
--   household_invitations  everyone could read every row, its token included, and a token joins a household.
--   email_action_items     "Service role can manage…" was given to everyone, not to the service role:
--                          any visitor could read and change items taken from people's email.
--   daily_briefs           anyone could add a brief to anyone's account.
-- The service role never needed them: it isn't held by row rules at all.
-- The join page looks an invitation up with invitation_preview(token), which answers for that one token only.
drop policy if exists "Anyone can view invitation by token" on public.household_invitations;
drop policy if exists "Anyone can view invitations by token" on public.household_invitations;
drop policy if exists "Service role can manage all email action items" on public.email_action_items;
drop policy if exists "Service can insert briefs" on public.daily_briefs;
revoke all on public.household_invitations, public.email_action_items, public.daily_briefs from anon;

-- An invitation says who sent it. Before, it found the sender's name only while their row wasn't
-- tied to their sign-in, so people set up on the phone were "Your partner".
create or replace function public.invitation_preview(invitation_token uuid)
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  select jsonb_build_object(
    'household_name', h.name,
    'inviter_name', coalesce((select fm.name from family_members fm where fm.user_id = i.invited_by and fm.is_full_user
        and (fm.auth_user_id is null or fm.auth_user_id = i.invited_by) order by fm.auth_user_id nulls last limit 1), 'Your partner'),
    'candidates', coalesce((select jsonb_agg(jsonb_build_object('id', fm.id, 'name', fm.name)) from family_members fm
        where fm.user_id = i.invited_by and fm.auth_user_id is null and not fm.is_full_user and coalesce(fm.role_label,'') not in ('child','kid','family')), '[]'::jsonb)
  )
  from household_invitations i join households h on h.id = i.household_id
  where i.token = invitation_token and i.accepted_at is null and i.expires_at > now();
$function$;
