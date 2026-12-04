begin;
do $guard$
begin
  if current_database() <> 'tlc_prototype' or inet_server_addr() is not null or
     current_setting('tlc.prototype_local', true) is distinct from 'enabled' then
    raise exception 'Prototype rollback requires the provisioned local Unix-socket database';
  end if;
end;
$guard$;
drop table public.prototype_order_lines;
drop table public.prototype_orders;
drop function prototype_private.record_order(uuid, uuid, text, jsonb);
drop function prototype_private.eligible(uuid);
drop schema prototype_private;
commit;
