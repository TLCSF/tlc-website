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
drop function prototype_private.staff_read(uuid, text, uuid, integer);
drop policy prototype_staff_line_projection on public.prototype_order_lines;
drop policy prototype_staff_order_projection on public.prototype_orders;
drop policy prototype_staff_actor on public.profiles;
drop table prototype_private.staff_access_events, prototype_private.staff_grants;
drop owned by prototype_staff_reader;
drop role prototype_staff_reader;
revoke usage on schema prototype_private from prototype_staff_app;
drop role prototype_staff_app;
commit;
