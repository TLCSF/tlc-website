begin;
do $guard$
begin
  if current_database() <> 'tlc_prototype' or inet_server_addr() is not null
     or current_setting('tlc.prototype_local', true) is distinct from 'enabled'
     or to_regclass('prototype_private.staff_grants') is null then
    raise exception 'Delivery simulation requires the provisioned local Unix-socket database';
  end if;
end
$guard$;

create table prototype_private.deliveries (
  order_id uuid primary key references public.prototype_orders(id),
  destination text not null check (destination in ('demo-a','demo-retry')),
  policy text not null check (policy = 'fictional-v1'),
  currency text not null default 'USD' check (currency = 'USD'),
  fee_minor integer not null check (fee_minor = 300),
  status text not null default 'queued' check (status in ('queued','in_progress','failed','completed'))
);
create table prototype_private.delivery_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references prototype_private.deliveries(order_id),
  attempt uuid not null,
  operation text not null check (operation in ('create','advance','retry')),
  previous_status text,
  status text not null check (status in ('queued','in_progress','failed','completed')),
  created_at timestamptz not null default clock_timestamp(),
  unique (order_id, attempt)
);
create table prototype_private.delivery_grants (
  actor uuid references public.profiles(id) on delete cascade,
  permission text check (permission in ('test_deliveries.read','test_deliveries.simulate')),
  primary key (actor,permission),
  check (actor in ('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006'))
);
create table prototype_private.delivery_access (
  id bigint generated always as identity primary key,
  actor uuid not null,
  operation text not null check (operation in ('list','detail','advance','retry')),
  created_at timestamptz not null default clock_timestamp()
);
alter table prototype_private.deliveries enable row level security;
alter table prototype_private.delivery_events enable row level security;
alter table prototype_private.delivery_grants enable row level security;
alter table prototype_private.delivery_access enable row level security;
revoke all on prototype_private.deliveries, prototype_private.delivery_events,
  prototype_private.delivery_grants, prototype_private.delivery_access
  from public, anon, authenticated, service_role, prototype_app, prototype_staff_app;

create function prototype_private.reject_delivery_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Simulation snapshots and events are immutable';
end
$$;
revoke all on function prototype_private.reject_delivery_mutation() from public, anon, authenticated, service_role;
create trigger delivery_snapshot_immutable before update of order_id,destination,policy,currency,fee_minor
  on prototype_private.deliveries for each row execute function prototype_private.reject_delivery_mutation();
create trigger delivery_events_append_only before update or delete
  on prototype_private.delivery_events for each row execute function prototype_private.reject_delivery_mutation();
create trigger delivery_access_append_only before update or delete
  on prototype_private.delivery_access for each row execute function prototype_private.reject_delivery_mutation();

-- One transaction owns both the existing receipt operation and the simulation.
create function prototype_private.record_delivery(
  actor uuid, submission uuid, cart_hash text, lines jsonb, destination_key text, policy_key text, quoted_fee integer
) returns uuid language plpgsql security definer set search_path = '' as $$
declare receipt uuid;
begin
  if destination_key is null or destination_key not in ('demo-a','demo-retry')
    or policy_key is distinct from 'fictional-v1' or quoted_fee is distinct from 300 then
    raise exception 'Invalid delivery quote';
  end if;
  receipt := prototype_private.record_order(actor, submission, cart_hash, lines);
  insert into prototype_private.deliveries(order_id,destination,policy,fee_minor)
    values(receipt,destination_key,policy_key,quoted_fee) on conflict (order_id) do nothing;
  if found then
    insert into prototype_private.delivery_events(order_id,attempt,operation,status) values(receipt,submission,'create','queued');
  elsif not exists (select 1 from prototype_private.deliveries d where d.order_id=receipt
    and d.destination=destination_key and d.policy=policy_key and d.fee_minor=quoted_fee) then
    raise exception 'Prototype request conflict';
  end if;
  return receipt;
end
$$;

create function prototype_private.delivery_projection(reference uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id',d.order_id,'destination',d.destination,'status',d.status,
    'policy',d.policy,'feeMinor',d.fee_minor,'events',coalesce((
      select jsonb_agg(jsonb_build_object('status',e.status,'createdAt',e.created_at) order by e.id)
      from prototype_private.delivery_events e where e.order_id=d.order_id
    ),'[]'::jsonb))
    from prototype_private.deliveries d where d.order_id=reference;
$$;

create function prototype_private.owner_delivery(actor uuid, reference uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not prototype_private.eligible(actor) or not exists (
    select 1 from public.prototype_orders o where o.id=reference and o.member_id=actor
  ) then return null; end if;
  return (select jsonb_build_object('id',d.order_id,'destination',d.destination,'status',d.status,
    'policy',d.policy,'feeMinor',d.fee_minor)
    from prototype_private.deliveries d where d.order_id=reference);
end
$$;

create function prototype_private.staff_delivery(
  actor_id uuid, operation text, reference uuid, page_offset integer,
  attempt_key uuid, expected text, next_status text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare can_read boolean; can_simulate boolean; current_status text; prior record; destination_key text;
begin
  if not exists (
    select 1 from public.profiles p where p.id=actor_id and p.approval='approved' and p.role in ('staff','admin')
    and ((p.id='00000000-0000-4000-8000-000000000005' and p.email='tlc-staging-a07-staff@example.invalid')
      or (p.id='00000000-0000-4000-8000-000000000006' and p.email='tlc-staging-a07-suspended@example.invalid'))
  ) then return null; end if;
  select exists(select 1 from prototype_private.delivery_grants g where g.actor=actor_id and g.permission='test_deliveries.read'),
    exists(select 1 from prototype_private.delivery_grants g where g.actor=actor_id and g.permission='test_deliveries.simulate')
    into can_read, can_simulate;

  if operation='permissions' then return jsonb_build_object('read',can_read,'simulate',can_simulate); end if;
  if operation='list' and can_read and page_offset between 0 and 980 then
    insert into prototype_private.delivery_access(actor,operation) values(actor_id,'list');
    return (select coalesce(jsonb_agg(to_jsonb(result) order by result.created_at desc,result.id desc),'[]'::jsonb)
      from (select d.order_id as id,d.destination,d.status,d.policy,d.fee_minor as "feeMinor",o.created_at
        from prototype_private.deliveries d join public.prototype_orders o on o.id=d.order_id
        where reference is null or d.order_id=reference order by o.created_at desc,d.order_id desc
        limit 21 offset page_offset) result);
  end if;
  if operation='detail' and can_read then
    insert into prototype_private.delivery_access(actor,operation) values(actor_id,'detail');
    return jsonb_build_object('data',prototype_private.delivery_projection(reference));
  end if;
  if operation not in ('advance','retry') or not can_simulate or attempt_key is null then return null; end if;

  select d.status,d.destination into current_status,destination_key
    from prototype_private.deliveries d where d.order_id=reference for update;
  if not found then return null; end if;
  select e.status,e.operation,e.previous_status into prior
    from prototype_private.delivery_events e where e.order_id=reference and e.attempt=attempt_key;
  if found then
    if prior.operation is distinct from operation or prior.previous_status is distinct from expected
      or prior.status is distinct from next_status then return null; end if;
    return jsonb_build_object('status',prior.status);
  end if;
  if current_status is distinct from expected or next_status is distinct from (case
    when operation='advance' and current_status='queued' then
      case when destination_key='demo-retry' then 'failed' else 'in_progress' end
    when operation='advance' and current_status='in_progress' then 'completed'
    when operation='retry' and current_status='failed' then 'in_progress'
    else 'invalid'
  end) or next_status not in ('failed','in_progress','completed') then return null; end if;

  insert into prototype_private.delivery_access(actor,operation) values(actor_id,operation);
  insert into prototype_private.delivery_events(order_id,attempt,operation,previous_status,status)
    values(reference,attempt_key,operation,current_status,next_status);
  update prototype_private.deliveries set status=next_status where order_id=reference;
  return jsonb_build_object('status',next_status);
end
$$;

revoke all on function prototype_private.record_delivery(uuid,uuid,text,jsonb,text,text,integer),
  prototype_private.delivery_projection(uuid), prototype_private.owner_delivery(uuid,uuid),
  prototype_private.staff_delivery(uuid,text,uuid,integer,uuid,text,text)
  from public, anon, authenticated, service_role, prototype_app, prototype_staff_app;
grant execute on function prototype_private.record_delivery(uuid,uuid,text,jsonb,text,text,integer),
  prototype_private.owner_delivery(uuid,uuid) to prototype_app;
grant execute on function prototype_private.staff_delivery(uuid,text,uuid,integer,uuid,text,text) to prototype_staff_app;
commit;
