-- One-time follow-up after team8-replace-suppliers.sql; already applied 2026-12-02.
-- Default ROLLBACK for review. Do not rerun against the already-updated catalog.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
select set_config('glazed.business_id','00000000-0000-4000-8000-000000000001',true);
do $$
declare b constant uuid:='00000000-0000-4000-8000-000000000001'; egg bigint; smith bigint;
begin
 if not exists(select 1 from businesses where id=b and name='Glazed Team 8') then raise exception 'Team 8 missing';end if;
 select id into strict egg from items where business_id=b and sku='T8-R-EGGS' and is_active and is_purchasable and preferred_supplier_id is null for update;
 select id into strict smith from suppliers where business_id=b and name='Smith''s Shop' and is_active for share;
 if exists(select 1 from item_suppliers where business_id=b and item_id=egg) then raise exception 'Egg supplier changed; review before assigning';end if;
 -- Restore the existing egg quote from the private pre-replacement backup: $0.25/each, pack 1, lead 0.
 insert into item_suppliers(business_id,item_id,supplier_id,unit_cost,pack_size,quoted_lead_time_days,is_preferred)
 values(b,egg,smith,0.25,1,0,true);
 update items set preferred_supplier_id=smith where business_id=b and id=egg;
 perform _emit_event('item.updated','items',egg,null,null,'Eggs assigned to Smith''s Shop as preferred supplier');
 perform _emit_event('supplier.updated','suppliers',smith,null,null,'Smith''s Shop now supplies Eggs, Oil and Yeast');
end $$;
select jsonb_build_object('item',i.name,'supplier',s.name,'unit_cost',x.unit_cost,'pack_size',x.pack_size,'lead_days',x.quoted_lead_time_days,'preferred',x.is_preferred)
 as assignment from items i join suppliers s on s.id=i.preferred_supplier_id and s.business_id=i.business_id join item_suppliers x on x.item_id=i.id and x.supplier_id=s.id and x.business_id=i.business_id
 where i.business_id='00000000-0000-4000-8000-000000000001' and i.sku='T8-R-EGGS';
rollback;
