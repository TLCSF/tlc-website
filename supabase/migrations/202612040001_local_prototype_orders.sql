begin;

-- This migration is deliberately ineligible for hosted databases.
do $guard$
begin
  if current_database() <> 'tlc_prototype' or inet_server_addr() is not null or
     current_setting('tlc.prototype_local', true) is distinct from 'enabled' or
     to_regrole('prototype_app') is null then
    raise exception 'Prototype orders require the provisioned local Unix-socket database';
  end if;
end;
$guard$;

create schema prototype_private;
revoke all on schema prototype_private from public, anon, authenticated;
grant usage on schema prototype_private to authenticated, prototype_app;

create table public.prototype_orders (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  status text not null default 'simulated_confirmed' check (status = 'simulated_confirmed'),
  currency text not null default 'USD' check (currency = 'USD'),
  total_minor bigint not null check (total_minor between 0 and 9007199254740991),
  request_key uuid not null,
  request_hash text not null check (request_hash ~ '^[a-f0-9]{64}$'),
  unique (member_id, request_key)
);
create index prototype_orders_history on public.prototype_orders (member_id, created_at desc);

create table public.prototype_order_lines (
  order_id uuid not null references public.prototype_orders(id),
  line_number integer not null check (line_number between 1 and 10),
  product_id text not null check (product_id = 'tlcStagingFixture.notebook'),
  variant_id text not null check (variant_id = product_id || ':grid'),
  title text not null check (length(title) between 1 and 160),
  variant_label text not null check (length(variant_label) between 1 and 80),
  quantity integer not null check (quantity between 1 and 5),
  unit_minor bigint not null check (unit_minor between 0 and 900719925474099),
  line_minor bigint generated always as (unit_minor * quantity) stored,
  primary key (order_id, line_number),
  unique (order_id, variant_id)
);

-- Profiles already have owner SELECT. Do not use the staff lookup policy as order authority.
create function prototype_private.eligible(member uuid)
returns boolean language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.profiles as p
    where p.id = member and p.email = case p.id
      when '00000000-0000-4000-8000-000000000002' then 'tlc-staging-a07-active@example.invalid'
      when '00000000-0000-4000-8000-000000000003' then 'tlc-staging-a07-legacy@example.invalid'
      when '00000000-0000-4000-8000-000000000004' then 'tlc-staging-a07-other@example.invalid'
      when '00000000-0000-4000-8000-000000000005' then 'tlc-staging-a07-staff@example.invalid'
    end and p.role in ('member_active', 'staff', 'admin')
      and p.approval = 'approved' and p.waiver in ('completed', 'legacy_verified')
  );
$$;
revoke all on function prototype_private.eligible(uuid) from public, anon, authenticated;
grant execute on function prototype_private.eligible(uuid) to authenticated;

alter table public.prototype_orders enable row level security;
alter table public.prototype_order_lines enable row level security;
revoke all on public.prototype_orders, public.prototype_order_lines from public, anon, authenticated, prototype_app, service_role;
grant select on public.prototype_orders, public.prototype_order_lines to authenticated;
create policy prototype_order_owner on public.prototype_orders for select to authenticated
  using (member_id = (select auth.uid()) and (select prototype_private.eligible(auth.uid())));
create policy prototype_line_owner on public.prototype_order_lines for select to authenticated
  using (exists (select 1 from public.prototype_orders o where o.id = order_id));

-- Only the local server bridge can invoke this transaction. Its input is a server-priced snapshot.
create function prototype_private.record_order(
  member uuid, idempotency_key uuid, cart_hash text, priced_lines jsonb
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  order_id uuid;
  saved_hash text;
  units integer;
  total bigint;
begin
  perform 1 from public.profiles where id = member for share;
  if not prototype_private.eligible(member) then raise exception 'Prototype member denied'; end if;
  if idempotency_key is null or cart_hash is null or cart_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid prototype request';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(member::text || ':' || idempotency_key::text, 0));
  select o.id, o.request_hash into order_id, saved_hash
    from public.prototype_orders o where o.member_id = member and o.request_key = idempotency_key;
  if found then
    if saved_hash <> cart_hash then raise exception 'Prototype request conflict'; end if;
    return order_id;
  end if;

  if jsonb_typeof(priced_lines) is distinct from 'array' or jsonb_array_length(priced_lines) not between 1 and 10 then
    raise exception 'Invalid prototype lines';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(priced_lines) as x("productId" text, "variantId" text,
      title text, label text, quantity int, "unitMinor" bigint)
    where "productId" is distinct from 'tlcStagingFixture.notebook'
      or "variantId" is distinct from 'tlcStagingFixture.notebook:grid'
      or coalesce(length(title),0) not between 1 and 160 or coalesce(length(label),0) not between 1 and 80
      or coalesce(quantity,0) not between 1 and 5
      or coalesce("unitMinor",-1) not between 0 and 900719925474099
  ) then raise exception 'Invalid prototype line values'; end if;
  select sum(quantity), sum(quantity * "unitMinor") into units, total
    from jsonb_to_recordset(priced_lines) as x(quantity int, "unitMinor" bigint);
  if units > 10 then raise exception 'Prototype quantity limit'; end if;

  insert into public.prototype_orders(member_id, request_key, request_hash, total_minor)
    values (member, idempotency_key, cart_hash, total) returning id into order_id;
  insert into public.prototype_order_lines
    (order_id,line_number,product_id,variant_id,title,variant_label,quantity,unit_minor)
    select order_id, ordinality::integer,
      item->>'productId',item->>'variantId',item->>'title',item->>'label',
      (item->>'quantity')::integer,(item->>'unitMinor')::bigint
    from jsonb_array_elements(priced_lines) with ordinality as x(item, ordinality);
  return order_id;
end;
$$;
revoke all on function prototype_private.record_order(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function prototype_private.record_order(uuid, uuid, text, jsonb) to prototype_app;
commit;
