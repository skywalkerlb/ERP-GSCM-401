-- On the isolated shop-production fixture. All changes roll back.
begin;
select set_config('glazed.business_id','00000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claim.sub',(select user_id::text from profiles where role='owner' limit 1),true);
select set_config('request.jwt.claim.role','authenticated',true);
do $$
declare shop bigint; apples bigint; product bigint; vendor bigint; customer bigint; sale bigint; foreign_shop bigint; other_business uuid := gen_random_uuid(); po bigint; mo bigint; plan bigint; suggestion record;
begin
 select id into strict shop from locations where name='Orem';
 insert into suppliers(code,name) values('APPLE-TEST','Apple supplier') returning id into vendor;
 insert into items(sku,name,item_type,is_manufactured) values('AF-TEST','Apple Fritter','finished',true) returning id into product;
 insert into items(sku,name,item_type,is_purchasable,uom) values('APPLE-TEST','Apples','raw',true,'lb') returning id into apples;
 insert into bom_lines(parent_item_id,component_item_id,qty_per) values(product,apples,1);
 perform _post_opening(jsonb_build_array(jsonb_build_object('item_id',apples,'location_id',shop,'qty',10,'unit_cost',1)));
 insert into bake_plans(plan_no,plan_date) values('BP-APPLE',_today()+1) returning id into plan;
 insert into bake_plan_lines(plan_id,item_id,location_id,planned_qty) values(plan,product,shop,14);
 insert into customers(name) values('Fritter test') returning id into customer;
 insert into sales_orders(so_number,customer_id,location_id,requested_for)
 values('SO-APPLE',customer,shop,((_today()+1)+time '12:00') at time zone 'America/Denver') returning id into sale;
 insert into so_lines(so_id,item_id,qty,unit_price) values(sale,product,14,1);
 perform set_config('role','authenticated',true);
 select * into strict suggestion from purchasing_needs(shop,7,true,false) where item_id=apples;
 if suggestion.qty<>4 or suggestion.firm_qty<>0 or suggestion.supplier_id is not null then raise exception 'Wrong draft plan or missing quote'; end if;
 perform release_bake_plan(plan);
 select * into strict suggestion from purchasing_needs(shop,7,true,false) where item_id=apples;
 if suggestion.shortage<>4 or suggestion.firm_qty<>4 then raise exception 'Wrong released plan need'; end if;
 perform set_config('role','postgres',true);
 insert into item_suppliers(item_id,supplier_id,unit_cost) values(apples,vendor,1);
 po:=_create_po(vendor,shop,jsonb_build_array(jsonb_build_object('item_id',apples,'qty',3)),null,'manual',null);
 update purchase_orders set status='sent',expected_on=_today()+2 where id=po;
 select * into strict suggestion from purchasing_needs(shop,7,true,false) where item_id=apples;
 if suggestion.shortage<>4 then raise exception 'Late receipt covered bake'; end if;
 update purchase_orders set expected_on=_today()+1 where id=po;
 update po_lines set expected_on=_today()+1 where po_id=po;
 perform set_config('role','authenticated',true);
 select * into strict suggestion from purchasing_needs(shop,7,true,false) where item_id=apples;
 if suggestion.shortage<>1 then raise exception 'Timely receipt did not cover bake'; end if;
 perform draft_purchasing_needs(shop,7,true,false,jsonb_build_array(jsonb_build_object('item_id',apples,'qty',1,'draft_qty',0)));
 select * into strict suggestion from purchasing_needs(shop,7,true,false) where item_id=apples;
 if suggestion.qty<>0 or suggestion.draft_qty<>1 then raise exception 'Draft coverage mismatch'; end if;
 begin
   perform draft_purchasing_needs(shop,7,true,false,jsonb_build_array(jsonb_build_object('item_id',apples,'qty',1,'draft_qty',0)));
   raise exception 'Duplicate submission succeeded';
 exception when raise_exception then
   if sqlerrm <> 'Suggestions changed. Refresh and review the quantities.' then raise; end if;
 end;
 mo:=create_production_order(product,3,_today()+1,shop);
 select * into strict suggestion from purchasing_needs(shop,7,true,false) where item_id=apples;
 if suggestion.qty<>3 or suggestion.shortage<>4 or suggestion.draft_qty<>1 then raise exception 'Shared stock or partial draft counted incorrectly'; end if;
 if exists(select 1 from purchasing_needs((select id from locations where name='Provo'),7,true,false) where item_id=apples)
 then raise exception 'Another shop picked up this shortage'; end if;
 perform set_config('role','postgres',true);
 update items set safety_stock_override=9 where id=apples;
 update production_orders set status='cancelled' where item_id=product;
 update sales_orders set status='cancelled' where id=sale;
 perform create_production_order(product,7,_today()+1,shop);
 select * into strict suggestion from purchasing_needs(shop,7,true,true) where item_id=apples;
 if suggestion.firm_qty<>0 or suggestion.qty<=0 or suggestion.shortage<>0 then raise exception 'Projected low must be optional'; end if;
 insert into businesses(id,name,slug) values(other_business,'Other shop test','apple-test-'||other_business);
 perform set_config('glazed.business_id',other_business::text,true);
 insert into locations(code,name,kind) values('APPLE-FOREIGN','Other business','shop') returning id into foreign_shop;
 perform set_config('glazed.business_id','00000000-0000-4000-8000-000000000001',true);
 perform set_config('role','authenticated',true);
 if exists(select 1 from purchasing_needs(foreign_shop,7,true,true)) then raise exception 'Foreign location exposed'; end if;
 begin
   perform draft_purchasing_needs(foreign_shop,7,true,false,jsonb_build_array(jsonb_build_object('item_id',apples,'qty',1,'draft_qty',0)));
   raise exception 'Foreign purchase succeeded';
 exception when raise_exception then
   if sqlerrm <> 'Suggestions changed. Refresh and review the quantities.' then raise; end if;
 end;
end $$;
rollback;
