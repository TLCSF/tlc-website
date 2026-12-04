-- Include only when initializing the isolated staging database.
-- Run inside the same transaction as the last initialization step.
revoke all on table public.profiles, public.member_events, public.admin_audit_log
from public, anon, authenticated, service_role;

grant usage on schema public to authenticated, service_role;
grant select (id, email, first_name, last_name, role, approval, waiver)
on public.profiles to authenticated;

-- Reserved for the isolated Smartwaiver test harness. The hosted site
-- does not receive a service-role key. Fixture provisioning uses SQL/owner.
grant select (id, email, role),
      update (role, approval, waiver, smartwaiver_participant_id,
              smartwaiver_signed_at, updated_at)
on public.profiles to service_role;
grant select (id, event_type, metadata),
      insert (profile_id, event_type, metadata)
on public.member_events to service_role;

-- Trigger execution does not require Data API users to execute its handler.
revoke execute on function public.handle_new_user()
from public, anon, authenticated, service_role;
