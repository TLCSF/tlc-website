begin;
do $guard$
begin
  if current_database() <> 'tlc_prototype' or inet_server_addr() is not null
     or current_setting('tlc.prototype_local', true) is distinct from 'enabled'
     or to_regclass('prototype_private.staff_grants') is null then
    raise exception 'Delivery simulation rollback requires the provisioned local Unix-socket database';
  end if;
end
$guard$;
drop function prototype_private.staff_delivery(uuid,text,uuid,integer,uuid,text,text),
  prototype_private.owner_delivery(uuid,uuid), prototype_private.delivery_projection(uuid),
  prototype_private.record_delivery(uuid,uuid,text,jsonb,text,text,integer);
drop table prototype_private.delivery_events, prototype_private.delivery_access,
  prototype_private.delivery_grants, prototype_private.deliveries;
drop function prototype_private.reject_delivery_mutation();
commit;
