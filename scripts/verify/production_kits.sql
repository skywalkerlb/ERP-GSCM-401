-- Rollback-only verification of shop production and manufactured kit sales.
begin;
do $$
declare
  prefix text := 'PROD-KIT-' || gen_random_uuid()::text;
  shop bigint; raw_item bigint; kit bigint; mo bigint; sale jsonb; denied boolean := false;
begin
  insert into locations(code,name,kind) values(prefix, 'Production kit shop', 'shop') returning id into shop;
  insert into items(sku,name,item_type,is_purchasable,uom) values(prefix || '-RAW','Component','raw',true,'each') returning id into raw_item;
  insert into items(sku,name,item_type,is_manufactured,is_sellable,list_price) values(prefix || '-KIT','Stocked kit','kit',true,true,10) returning id into kit;
  insert into bom_lines(parent_item_id,component_item_id,qty_per) values(kit,raw_item,2);
  perform _post_opening(jsonb_build_array(jsonb_build_object('item_id',raw_item,'location_id',shop,'qty',10,'unit_cost',2)),0,now());
  mo := create_production_order(kit,3,_today(),shop,null,now());
  perform start_production_order(mo,3,now());
  perform complete_production_order(mo,3,'[]',now());
  if (select qty_on_hand from inventory_balances where item_id=raw_item and location_id=shop) <> 4
    or (select qty_on_hand from inventory_balances where item_id=kit and location_id=shop) <> 3 then
    raise exception 'Shop production failed to issue components and receive kits';
  end if;
  begin update items set is_manufactured=false where id=kit; exception when raise_exception then denied:=true; end;
  if not denied then raise exception 'Switching a stocked kit to sale-time assembly was allowed'; end if;
  sale := complete_sale(shop,jsonb_build_array(jsonb_build_object('item_id',kit,'qty',1)),p_at=>now());
  if (select qty_on_hand from inventory_balances where item_id=raw_item and location_id=shop) <> 4
    or (select qty_on_hand from inventory_balances where item_id=kit and location_id=shop) <> 2
    or exists(select 1 from inventory_transactions where ref_type='sale' and ref_id=(sale->>'sale_id')::bigint and item_id=raw_item) then
    raise exception 'Manufactured kit sale must consume only finished kit stock';
  end if;
  raise notice 'PASS: shop production and manufactured kit sale';
end $$;
rollback;
