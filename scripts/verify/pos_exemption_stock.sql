-- Run as postgres after all migrations on a disposable database. All changes roll back.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  cashier_actor uuid := gen_random_uuid();
  shopper_id uuid := gen_random_uuid();
  tenant uuid;
  shop bigint;
  second_shop bigint;
  customer bigint;
  donut bigint;
  kit bigint;
  other_kit bigint;
  stocked_kit bigint;
  ingredient bigint;
  exempt_sale bigint;
  exempt_line bigint;
  pickup bigint;
  future_pickup bigint;
  stocked_pickup bigint;
  production_id bigint;
  supplier bigint;
  po bigint;
  foreign_shop bigint;
  snapshot jsonb;
  result jsonb;
  one_donut jsonb;
  mixed_cart jsonb;
  two_donuts jsonb;
  today text := 'Checkout ' || gen_random_uuid();
  invalid_reason text;
  before_posting bigint[];
begin
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
  select uid,uid||'@example.invalid',now(),'{}','{"registration_intent":"business"}'
    from unnest(array[owner_id,cashier_actor,shopper_id]) uid;
  update platform_settings set business_registration_enabled = true where id;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  tenant := (create_business(today,'First shop','Test address',gen_random_uuid())->>'business_id')::uuid;
  select min(id) into foreign_shop from locations where business_id <> tenant and kind = 'shop';
  perform set_config('glazed.business_id',tenant::text,true);
  select id into strict shop from locations where business_id = tenant;
  update app_settings set produce_at_shops = true where id = 1 and business_id = tenant;
  update locations set tax_rate = 0.0725 where id = shop;
  insert into locations(code,name,kind) values ('OTHER','Second shop','shop') returning id into second_shop;
  insert into customers(name,kind,auth_user_id) values ('Pickup customer','retail',shopper_id) returning id into customer;
  insert into profiles(user_id,full_name,role,customer_id) values
    (cashier_actor,'Test cashier','cashier',null),(shopper_id,'Pickup customer','customer',customer);

  insert into items(sku,name,item_type,is_sellable,list_price)
    values ('DONUT','Fresh donut','finished',true,10) returning id into donut;
  insert into items(sku,name,item_type,is_sellable,list_price)
    values ('KIT','Two-donut kit','kit',true,15) returning id into kit;
  insert into items(sku,name,item_type,is_sellable,list_price)
    values ('OTHER-KIT','Single-donut kit','kit',true,9) returning id into other_kit;
  insert into items(sku,name,item_type,is_sellable,is_manufactured,list_price)
    values ('STOCKED','Stocked kit','kit',true,true,8) returning id into stocked_kit;
  insert into items(sku,name,item_type,is_purchasable,reorder_point)
    values ('ING','Ingredient','raw',true,5) returning id into ingredient;
  insert into bom_lines(parent_item_id,component_item_id,qty_per)
    values (kit,donut,2),(other_kit,donut,1),(stocked_kit,ingredient,1);
  insert into suppliers(code,name) values ('CHECKOUT-SUP','Ingredient supplier') returning id into supplier;
  insert into item_suppliers(item_id,supplier_id,unit_cost,is_preferred) values (ingredient,supplier,1,true);
  perform _post_opening(jsonb_build_array(
    jsonb_build_object('item_id',donut,'location_id',shop,'qty',10,'unit_cost',1),
    jsonb_build_object('item_id',donut,'location_id',shop,'qty',3,'unit_cost',1,'condition','day_old'),
    jsonb_build_object('item_id',donut,'location_id',second_shop,'qty',7,'unit_cost',1),
    jsonb_build_object('item_id',stocked_kit,'location_id',shop,'qty',1,'unit_cost',1)),0,now());

  one_donut := jsonb_build_array(jsonb_build_object('item_id',donut,'qty',1));
  two_donuts := jsonb_build_array(jsonb_build_object('item_id',donut,'qty',2));
  mixed_cart := jsonb_build_array(jsonb_build_object('item_id',kit,'qty',1),jsonb_build_object('item_id',other_kit,'qty',1));

  perform set_config('request.jwt.claim.sub',shopper_id::text,true);
  set local role authenticated;
  begin
    perform get_checkout_stock(shop);
    raise exception 'Customer read staff stock';
  exception when insufficient_privilege then null;
  end;
  begin
    perform complete_sale(shop,one_donut,p_tax_exemption_reason=>'Invalid customer override');
    raise exception 'Customer posted exempt sale';
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claim.sub',cashier_actor::text,true);
  set local role authenticated;
  if foreign_shop is not null then
    begin
      perform get_checkout_stock(foreign_shop);
      raise exception 'Read checkout stock from a foreign tenant';
    exception when raise_exception then
      if sqlerrm <> 'Choose an active shop.' then raise; end if;
    end;
  end if;
  foreach invalid_reason in array array['', E' \t\n ', repeat('x',251)] loop
    begin
      perform complete_sale(shop,one_donut,p_tax_exemption_reason=>invalid_reason);
      raise exception 'Accepted an invalid exemption reason';
    exception when raise_exception then
      if sqlerrm not like 'Enter a sales tax exemption%' then raise; end if;
    end;
  end loop;
  result := complete_sale(shop,two_donuts,'{"code":"EMPGlazed","type":"pct","value":20}',
    '{"method":"cash","tendered":20}',p_tax_exemption_reason=>E'\t Order reference 42  ');
  exempt_sale := (result->>'sale_id')::bigint;
  select id into strict exempt_line from sale_lines where sale_id = exempt_sale;
  if (result->>'tax_total')::numeric <> 0 or (result->>'total')::numeric <> 16
    or (result->>'change_due')::numeric <> 4 or not exists (
      select 1 from sales s where s.id = exempt_sale and s.tax_rate = 0
      and s.tax_exemption_reason = 'Order reference 42' and s.cashier_id = cashier_actor and s.business_id = tenant
    ) or exists (
      select 1 from journal_lines j join sales s on s.journal_entry_id = j.entry_id
      where s.id = exempt_sale and j.account_code = '2100' and (j.debit <> 0 or j.credit <> 0)
    ) then raise exception 'Exempt sale tax, tender, reason or liability is wrong: %', result; end if;
  result := process_return(exempt_sale,jsonb_build_array(jsonb_build_object('sale_line_id',exempt_line,'qty',1)),
    one_donut,'cash');
  if (result->>'refund_total')::numeric <> 8 or (result->>'net_due')::numeric <> 2.73
    or not exists(select 1 from returns r where r.id = (result->>'return_id')::bigint and r.tax_refund = 0)
    then raise exception 'Exempt refund or taxable exchange posted incorrectly: %', result; end if;
  result := complete_sale(shop,one_donut);
  if (result->>'tax_total')::numeric <> .73 or (result->>'total')::numeric <> 10.73 then
    raise exception 'A subsequent sale must use the shop rate: %', result;
  end if;
  raise notice 'PASS: cashier exemption reason, discount, cash, GL, refund, taxable exchange and following taxable sale';

  pickup := create_sales_order(customer,shop,now()+interval '1 day',jsonb_build_array(
    jsonb_build_object('item_id',kit,'qty',2),jsonb_build_object('item_id',donut,'qty',1)));
  stocked_pickup := create_sales_order(customer,shop,now()+interval '1 day',
    jsonb_build_array(jsonb_build_object('item_id',stocked_kit,'qty',1)));
  snapshot := get_checkout_stock(shop);
  if not snapshot @> jsonb_build_array(
      jsonb_build_object('item_id',donut,'condition','fresh','on_hand',7,'unreserved',2),
      jsonb_build_object('item_id',donut,'condition','day_old','on_hand',3,'unreserved',3),
      jsonb_build_object('item_id',stocked_kit,'stock_item_id',stocked_kit,'on_hand',1,'unreserved',0))
    or not exists(select 1 from get_catalog_availability() c where c.item_id = donut and c.location_id = second_shop and c.available_qty = 7)
    or not exists(select 1 from v_item_availability a where a.item_id = donut and a.location_id = shop and a.allocated = 5 and a.available = 5) then
    raise exception 'Shop, day-old, kit component or manufactured-kit availability is wrong: %', snapshot;
  end if;
  before_posting := array[(select count(*) from sales),(select count(*) from inventory_transactions),(select count(*) from journal_entries)];
  begin
    perform complete_sale(shop,mixed_cart,p_tax_exemption_reason=>'Stock race');
    raise exception 'Shared-component cart used reserved stock';
  exception when raise_exception then
    if sqlerrm not like '%after pickup reservations%' then raise; end if;
  end;
  begin
    perform complete_sale(shop,jsonb_build_array(jsonb_build_object('item_id',stocked_kit,'qty',1)));
    raise exception 'Stocked kit used reserved finished units';
  exception when raise_exception then
    if sqlerrm not like '%after pickup reservations%' then raise; end if;
  end;
  if before_posting <> array[(select count(*) from sales),(select count(*) from inventory_transactions),(select count(*) from journal_entries)] then
    raise exception 'Failed stock check changed sales, stock ledger or GL';
  end if;
  perform complete_sale(shop,two_donuts);
  perform complete_sale(shop,jsonb_build_array(jsonb_build_object('item_id',donut,'qty',1,'condition','day_old')));
  perform fulfill_sales_order(pickup);
  perform fulfill_sales_order(stocked_pickup);
  if not (get_checkout_stock(shop) @> jsonb_build_array(
      jsonb_build_object('item_id',donut,'condition','fresh','on_hand',0,'unreserved',0),
      jsonb_build_object('item_id',donut,'condition','day_old','on_hand',2,'unreserved',2),
      jsonb_build_object('item_id',stocked_kit,'on_hand',0))) then
    raise exception 'Last fresh unit, condition or stocked kit did not clear after fulfillment';
  end if;
  future_pickup := create_sales_order(customer,shop,now()+interval '3 days',two_donuts);
  begin
    perform fulfill_sales_order(future_pickup);
    raise exception 'Fulfilled fresh order with only day-old stock';
  exception when raise_exception then
    if sqlerrm not like 'No Fresh donut left%' then raise; end if;
  end;
  if not exists(select 1 from v_item_availability a where a.item_id = donut and a.location_id = shop and a.backordered = 2) then
    raise exception 'Day-old stock hid future fresh backorder';
  end if;
  reset role;
  raise notice 'PASS: shared kit reservations, manufactured kits, day-old and location isolation, fulfillment and future backorders';

  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  begin
    perform create_transfer(shop,second_shop,one_donut);
    raise exception 'Moved missing fresh units';
  exception when raise_exception then
    if sqlerrm not like 'No Fresh donut left%' then raise; end if;
  end;
  begin
    perform log_waste(shop,jsonb_build_array(jsonb_build_object('item_id',donut,'qty',1,'reason_code','DROPPED')));
    raise exception 'Logged waste against missing units';
  exception when raise_exception then
    if sqlerrm not like 'No Fresh donut left%' then raise; end if;
  end;
  begin
    perform post_adjustment(shop,'damage',jsonb_build_array(jsonb_build_object('item_id',donut,'qty_delta',-1,'reason_code','DAMAGE')));
    raise exception 'Damaged missing units';
  exception when raise_exception then
    if sqlerrm not like 'Only 0 Fresh donut%the count cannot go below zero.%' then raise; end if;
  end;
  production_id := create_production_order(stocked_kit,2,_today()+2,p_location_id=>shop);
  begin
    perform start_production_order(production_id,2);
    raise exception 'Started a batch without components';
  exception when raise_exception then
    if sqlerrm not like 'No Ingredient left%' then raise; end if;
  end;
  if not exists(select 1 from mrp_weekly(_today(),4,false) m where m.item_id = ingredient and m.planned_order_qty = 2)
     or not exists(select 1 from replenish_suggestions(false,true,7) r where r.item_id = ingredient and r.mrp_qty = 2) then
    raise exception 'Component stockout did not reach MRP and replenishment';
  end if;
  po := create_purchase_order(supplier,shop,jsonb_build_array(jsonb_build_object('item_id',ingredient,'qty',2)));
  perform send_purchase_order(po);
  perform receive_purchase_order(po);
  if exists(select 1 from replenish_suggestions(false,true,7) r where r.item_id = ingredient)
     or not exists(select 1 from v_item_availability a where a.item_id = ingredient and a.location_id = shop and a.on_hand = 2)
     or not exists(select 1 from inventory_transactions t where t.item_id = ingredient and t.txn_type = 'receipt_po' and t.qty_delta = 2) then
    raise exception 'Receipt did not restock the ingredient and cover the MRP requirement';
  end if;
  perform start_production_order(production_id,2);
  perform complete_production_order(production_id,2);
  if not (get_checkout_stock(shop) @> jsonb_build_array(jsonb_build_object('item_id',stocked_kit,'on_hand',2,'unreserved',2))) then
    raise exception 'Completed production did not restock the sellable kit';
  end if;
  perform create_transfer(second_shop,shop,two_donuts);
  if not (get_checkout_stock(shop) @> jsonb_build_array(jsonb_build_object('item_id',donut,'condition','fresh','on_hand',2,'unreserved',0))) then
    raise exception 'Stock transfer did not restock the existing reservation';
  end if;
  perform cancel_sales_order(future_pickup);
  if not (get_checkout_stock(shop) @> jsonb_build_array(jsonb_build_object('item_id',donut,'condition','fresh','on_hand',2,'unreserved',2)))
     or not exists(select 1 from inventory_transactions t where t.location_id = shop and t.item_id = donut and t.txn_type = 'transfer_in' and t.qty_delta = 2)
     or not exists(select 1 from get_catalog_availability() c where c.item_id = donut and c.location_id = shop and c.available_qty = 2) then
    raise exception 'Restocking or cancellation did not refresh ledger, POS and catalog';
  end if;
  reset role;
  raise notice 'PASS: transfer, waste, adjustment and production stockout guards, MRP, replenishment, receipt, production and release';
end $$;
set constraints all immediate;
rollback;
