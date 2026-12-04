begin;

lock table public.profiles in access exclusive mode;

-- The website has no member profile-edit flow. Service-role writes and
-- the existing auth.users insert trigger are outside these grants.
revoke update on table public.profiles from public, anon, authenticated;

do $$
declare
  profile_column name;
begin
  for profile_column in
    select attname from pg_attribute
    where attrelid = 'public.profiles'::regclass
      and attnum > 0 and not attisdropped
  loop
    execute format(
      'revoke update (%I) on public.profiles from public, anon, authenticated',
      profile_column
    );

    if has_column_privilege('anon', 'public.profiles', profile_column, 'UPDATE')
       or has_column_privilege('authenticated', 'public.profiles', profile_column, 'UPDATE') then
      raise exception 'Inherited UPDATE still applies to public.profiles.%', profile_column;
    end if;
  end loop;

  -- This helper must read profiles without evaluating the staff policy.
  -- Refuse to install it with a definer that would re-enter RLS.
  if not exists (
    select 1 from pg_class as relation
    join pg_roles as definer on definer.rolname = current_user
    where relation.oid = 'public.profiles'::regclass
      and relation.relrowsecurity
      and (definer.rolsuper or definer.rolbypassrls
           or (relation.relowner = definer.oid and not relation.relforcerowsecurity))
  ) then
    raise exception 'Run as a trusted profiles owner or an RLS-bypassing migration role with RLS enabled';
  end if;
end
$$;

drop policy "Users can update own basic profile" on public.profiles;
drop policy "Staff can view profiles" on public.profiles;

create function public.can_lookup_members()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as profile
    where profile.id = (select auth.uid())
      and profile.role in ('staff', 'admin')
      and profile.approval = 'approved'
  );
$$;

revoke all on function public.can_lookup_members() from public, anon, authenticated;
grant execute on function public.can_lookup_members() to authenticated;

create policy "Staff can view profiles"
on public.profiles for select to authenticated
using ((select public.can_lookup_members()));

commit;
