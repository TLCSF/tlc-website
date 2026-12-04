-- Run after the migrations on an isolated Supabase database as postgres.
-- All synthetic rows are rolled back.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'member@example.invalid'),
  ('00000000-0000-0000-0000-000000000002', 'staff@example.invalid'),
  ('00000000-0000-0000-0000-000000000003', 'revoked@example.invalid'),
  ('00000000-0000-0000-0000-000000000004', 'legacy@example.invalid');

do $$
begin
  if not exists (
    select 1 from public.profiles
    where id = '00000000-0000-0000-0000-000000000001'
      and role = 'member_pending' and approval = 'pending' and waiver = 'not_started'
  ) then
    raise exception 'Registration did not create a pending profile';
  end if;
end
$$;

set local role service_role;
update public.profiles set role = 'staff', approval = 'approved'
where id in ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003');
update public.profiles set approval = 'suspended'
where id = '00000000-0000-0000-0000-000000000003';
update public.profiles set role = 'member_active', approval = 'approved', waiver = 'legacy_verified'
where id = '00000000-0000-0000-0000-000000000004';
reset role;

set local role anon;
do $$
begin
  begin
    if exists (select id from public.profiles) then
      raise exception 'Anonymous profile read was allowed';
    end if;
  exception when insufficient_privilege then
    -- Staging can deny access at the SQL grant layer before RLS is evaluated.
    null;
  end;
  if has_function_privilege(current_user, 'public.can_lookup_members()', 'EXECUTE') then
    raise exception 'Anonymous staff RPC was allowed';
  end if;
end
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);

do $$
begin
  if (select count(*) from public.profiles) <> 1 or not exists (
    select 1 from public.profiles where id = auth.uid()
  ) or public.can_lookup_members() then
    raise exception 'Ordinary account must see exactly its own profile';
  end if;

  if exists (
    select 1 from pg_attribute
    where attrelid = 'public.profiles'::regclass and attnum > 0 and not attisdropped
      and (has_column_privilege('anon', attrelid, attnum, 'UPDATE')
        or has_column_privilege('authenticated', attrelid, attnum, 'UPDATE'))
  ) then
    raise exception 'A client role still has profile column UPDATE';
  end if;
end
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
do $$
begin
  if not public.can_lookup_members() or not exists (
    select 1 from public.profiles where id = '00000000-0000-0000-0000-000000000001'
  ) then
    raise exception 'Approved staff lookup failed';
  end if;
end
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
do $$
begin
  if public.can_lookup_members() or (select count(*) from public.profiles) <> 1 then
    raise exception 'Suspended staff lookup was allowed';
  end if;
end
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', true);
do $$
begin
  if not exists (
    select 1 from public.profiles where id = auth.uid() and waiver = 'legacy_verified'
  ) then
    raise exception 'Legacy membership read failed';
  end if;
end
$$;

reset role;
set local role service_role;
update public.profiles
set role = 'member_active', approval = 'approved', waiver = 'completed',
    smartwaiver_participant_id = 'synthetic-waiver', smartwaiver_signed_at = now()
where id = '00000000-0000-0000-0000-000000000001';
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
do $$
begin
  if not exists (
    select 1 from public.profiles where id = auth.uid()
      and role = 'member_active' and approval = 'approved' and waiver = 'completed'
  ) then
    raise exception 'Simulated service-role waiver activation failed';
  end if;
end
$$;

rollback;
