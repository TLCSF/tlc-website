begin;
do $guard$
begin
  if current_database() <> 'tlc_prototype' or inet_server_addr() is not null
     or current_setting('tlc.prototype_local', true) is distinct from 'enabled'
     or to_regrole('prototype_app') is null then
    raise exception 'Staff operations require the provisioned local Unix-socket database';
  end if;
end
$guard$;

create role prototype_staff_reader nologin nobypassrls;
create role prototype_staff_app login noinherit nobypassrls;
grant usage on schema prototype_private to prototype_staff_app;
grant usage on schema prototype_private, public to prototype_staff_reader;
create table prototype_private.staff_grants (
  actor uuid references public.profiles(id) on delete cascade,
  permission text check (permission in ('test_orders.read', 'test_activity.read')),
  primary key (actor, permission),
  check (actor in ('00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000006'))
);
create table prototype_private.staff_access_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default clock_timestamp(),
  actor uuid not null,
  action text not null check (action in ('orders.list', 'orders.detail', 'activity.list')),
  outcome text not null check (outcome in ('allowed', 'no_match')),
  receipt_id uuid
);
alter table prototype_private.staff_grants enable row level security;
alter table prototype_private.staff_access_events enable row level security;
revoke all on prototype_private.staff_grants, prototype_private.staff_access_events
  from public, anon, authenticated, service_role, prototype_app;
grant select on prototype_private.staff_grants to prototype_staff_reader;
grant select (id, occurred_at, action, outcome, receipt_id),
  insert (actor, action, outcome, receipt_id) on prototype_private.staff_access_events to prototype_staff_reader;
grant select (id, role, approval, email) on public.profiles to prototype_staff_reader;
grant select (id, member_id, created_at, currency, total_minor) on public.prototype_orders to prototype_staff_reader;
grant select (order_id, line_number, title, variant_label, quantity, unit_minor, line_minor)
  on public.prototype_order_lines to prototype_staff_reader;

create policy prototype_staff_actor on public.profiles for select to prototype_staff_reader using (
  (id = '00000000-0000-4000-8000-000000000005' and email = 'tlc-staging-a07-staff@example.invalid')
  or (id = '00000000-0000-4000-8000-000000000006' and email = 'tlc-staging-a07-suspended@example.invalid')
);
create policy prototype_staff_permissions on prototype_private.staff_grants
  for select to prototype_staff_reader using (true);
create policy prototype_staff_events_read on prototype_private.staff_access_events
  for select to prototype_staff_reader using (true);
create policy prototype_staff_events_append on prototype_private.staff_access_events
  for insert to prototype_staff_reader with check (true);
create policy prototype_staff_order_projection on public.prototype_orders for select to prototype_staff_reader
  using (member_id in ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003',
    '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000005'));
create policy prototype_staff_line_projection on public.prototype_order_lines for select to prototype_staff_reader
  using (exists (select 1 from public.prototype_orders o where o.id = order_id));

create function prototype_private.staff_read(actor_id uuid, operation text, reference uuid, page_offset integer)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  orders_allowed boolean;
  activity_allowed boolean;
  result jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = actor_id
    and p.role in ('staff','admin') and p.approval = 'approved') then
    return null;
  end if;
  select exists (select 1 from prototype_private.staff_grants g
    where g.actor = actor_id and g.permission = 'test_orders.read'),
    exists (select 1 from prototype_private.staff_grants g
    where g.actor = actor_id and g.permission = 'test_activity.read')
    into orders_allowed, activity_allowed;
  if operation = 'permissions' then
    return jsonb_build_object('orders', orders_allowed, 'activity', activity_allowed);
  end if;
  if page_offset is null or page_offset < 0 or page_offset > 980 then return null; end if;
  if operation = 'orders.list' and orders_allowed then
    select coalesce(jsonb_agg(to_jsonb(row) order by row."createdAt" desc, row.id desc), '[]'::jsonb) into result
    from (
      select o.id, o.created_at as "createdAt", o.currency, o.total_minor as "totalMinor",
        (select sum(l.quantity) from public.prototype_order_lines l where l.order_id = o.id) as quantity
      from public.prototype_orders o
      where reference is null or o.id = reference
      order by o.created_at desc, o.id desc limit 21 offset page_offset
    ) row;
  elsif operation = 'orders.detail' and orders_allowed and reference is not null then
    select jsonb_build_object('id', o.id, 'createdAt', o.created_at, 'currency', o.currency, 'totalMinor', o.total_minor,
      'lines', (select jsonb_agg(jsonb_build_object('number', l.line_number, 'title', l.title,
        'variant', l.variant_label, 'quantity', l.quantity, 'unitMinor', l.unit_minor,
        'lineMinor', l.line_minor) order by l.line_number)
        from public.prototype_order_lines l where l.order_id = o.id)) into result
    from public.prototype_orders o where o.id = reference;
  elsif operation = 'activity.list' and activity_allowed then
    select coalesce(jsonb_agg(to_jsonb(row) order by row."occurredAt" desc, row.id desc), '[]'::jsonb) into result
    from (select id, occurred_at as "occurredAt", action, outcome, receipt_id as reference
      from prototype_private.staff_access_events order by occurred_at desc, id desc limit 21 offset page_offset) row;
  else
    return null;
  end if;
  insert into prototype_private.staff_access_events (actor, action, outcome, receipt_id)
    values (actor_id, operation, case when result is null or result = '[]'::jsonb then 'no_match' else 'allowed' end,
      case when operation like 'orders.%' and result is not null and result <> '[]'::jsonb then reference end);
  return jsonb_build_object('data', result);
end
$$;
alter function prototype_private.staff_read(uuid, text, uuid, integer) owner to prototype_staff_reader;
revoke all on function prototype_private.staff_read(uuid, text, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function prototype_private.staff_read(uuid, text, uuid, integer) to prototype_staff_app;
commit;
