-- Run inside an administrator transaction, after the shop-production migration.
-- Team 8 only. History and internal movements are remapped, never deleted/replayed.
set local role postgres;
set local lock_timeout='10s';
set local statement_timeout='0';
select set_config('glazed.business_id','00000000-0000-4000-8000-000000000001',true);
create temporary table shop_merge_result(result jsonb) on commit drop;
do $$
declare
 business constant uuid := '00000000-0000-4000-8000-000000000001';
 city text; source_id bigint; target_id bigint; f record; v_map record; col record;
 costs_before text; costs_after text; postings_before text; postings_after text;
 sales_before text; sales_after text; others_before text; others_after text;
 total_before numeric; total_after numeric;
begin
 perform pg_advisory_xact_lock(84012026);
 perform 1 from businesses where id=business and name='Glazed Team 8' for update;
 if not found then raise exception 'Expected exact Team 8 business';end if;
 if (select produce_at_shops from app_settings where business_id=business and id=1)
   and not exists(select 1 from locations where business_id=business and kind='kitchen') then
  insert into shop_merge_result values(jsonb_build_object('status','already consolidated'));return;
 end if;
 create temporary table city_location_map(source_id bigint primary key,target_id bigint not null,old_name text,old_code text,new_name text,new_code text) on commit drop;
 foreach city in array array['Provo','Orem','Salt Lake'] loop
  select id into strict source_id from locations where business_id=business and name=city||' Kitchen' and kind='kitchen';
  select id into strict target_id from locations where business_id=business and name=city and kind='shop' and is_active;
  insert into city_location_map select k.id,s.id,k.name,k.code,s.name,s.code from locations k cross join locations s where k.id=source_id and s.id=target_id;
 end loop;
 if (select count(*) from locations where business_id=business)<>6 then raise exception 'Location set changed; review before consolidating';end if;
 select md5(coalesce(string_agg(md5(to_jsonb(c)::text),'' order by c.item_id),'')) into costs_before from item_costs c where business_id=business;
 select md5(coalesce(string_agg(md5((to_jsonb(j)-'location_id')::text),'' order by j.id),'')) into postings_before from journal_lines j where business_id=business;
 select md5(coalesce(string_agg(md5(to_jsonb(s)::text),'' order by s.id),'')) into sales_before from sales s where business_id=business;
 select md5(coalesce(string_agg(md5(to_jsonb(l)::text),'' order by l.id),'')) into others_before from locations l where business_id<>business;
 select sum(qty_on_hand) into total_before from inventory_balances where business_id=business;
 create temporary table merge_stock_before on commit drop as
  select b.item_id,coalesce(m.target_id,b.location_id) location_id,b.condition,sum(b.qty_on_hand) qty
  from inventory_balances b left join city_location_map m on m.source_id=b.location_id where b.business_id=business group by 1,2,3;
 -- The old kitchen-to-counter transfers become same-location internal audit records.
 update transfers t set is_location_merge=true
 from city_location_map m where t.business_id=business and t.from_location_id=m.source_id and t.to_location_id=m.target_id;
 insert into inventory_balances(item_id,location_id,condition,qty_on_hand,business_id)
 select b.item_id,m.target_id,b.condition,b.qty_on_hand,b.business_id from inventory_balances b join city_location_map m on m.source_id=b.location_id where b.business_id=business
 on conflict(item_id,location_id,condition) do update set qty_on_hand=inventory_balances.qty_on_hand+excluded.qty_on_hand;
 delete from inventory_balances b using city_location_map m where b.business_id=business and b.location_id=m.source_id;
 -- Discover every real FK to locations, including profiles, finance, receipts and forecasts.
 for f in
  select distinct sn.nspname schema_name,sc.relname table_name,sa.attname column_name
  from pg_constraint fk join pg_class sc on sc.oid=fk.conrelid join pg_namespace sn on sn.oid=sc.relnamespace
  cross join lateral unnest(fk.conkey,fk.confkey) u(src,dst)
  join pg_attribute sa on sa.attrelid=fk.conrelid and sa.attnum=u.src
  join pg_attribute da on da.attrelid=fk.confrelid and da.attnum=u.dst
  where fk.contype='f' and fk.confrelid='public.locations'::regclass and sn.nspname='public' and da.attname='id' and sc.relname<>'inventory_balances'
 loop
  execute format('update %I.%I r set %I=m.target_id from city_location_map m where r.business_id=$1 and r.%I=m.source_id',f.schema_name,f.table_name,f.column_name,f.column_name) using business;
 end loop;
 -- Preserve historical wording while replacing obsolete location names and codes.
 for col in select table_name,column_name from information_schema.columns where table_schema='public'
  and table_name in('app_events','inventory_transactions','inventory_adjustments','purchase_orders','sales_orders','journal_entries','production_orders')
  and data_type in('text','character varying')
 loop
  for v_map in select * from city_location_map loop
   execute format('update public.%I set %I=replace(replace(%I,$2,$3),$4,$5) where business_id=$1 and (%I like $6 or %I like $7)',col.table_name,col.column_name,col.column_name,col.column_name,col.column_name)
    using business,v_map.old_name,v_map.new_name,v_map.old_code,v_map.new_code,'%'||v_map.old_name||'%','%'||v_map.old_code||'%';
  end loop;
 end loop;
 delete from locations l using city_location_map m where l.business_id=business and l.id=m.source_id;
 update app_settings set produce_at_shops=true where business_id=business and id=1;
 select sum(qty_on_hand) into total_after from inventory_balances where business_id=business;
 if total_before is distinct from total_after then raise exception 'Inventory quantity changed';end if;
 if exists(select 1 from merge_stock_before e full join inventory_balances b on b.business_id=business and b.item_id=e.item_id and b.location_id=e.location_id and b.condition=e.condition
  where (b.business_id=business or e.item_id is not null) and coalesce(b.qty_on_hand,0)<>coalesce(e.qty,0)) then raise exception 'Per-shop stock did not merge exactly';end if;
 if exists(select 1 from inventory_balances b left join(select item_id,location_id,condition,sum(qty_delta) qty from inventory_transactions where business_id=business group by 1,2,3)t using(item_id,location_id,condition)
  where b.business_id=business and b.qty_on_hand<>coalesce(t.qty,0)) then raise exception 'Ledger does not reconcile';end if;
 select md5(coalesce(string_agg(md5(to_jsonb(c)::text),'' order by c.item_id),'')) into costs_after from item_costs c where business_id=business;
 select md5(coalesce(string_agg(md5((to_jsonb(j)-'location_id')::text),'' order by j.id),'')) into postings_after from journal_lines j where business_id=business;
 select md5(coalesce(string_agg(md5(to_jsonb(s)::text),'' order by s.id),'')) into sales_after from sales s where business_id=business;
 select md5(coalesce(string_agg(md5(to_jsonb(l)::text),'' order by l.id),'')) into others_after from locations l where business_id<>business;
 if costs_before<>costs_after or postings_before<>postings_after or sales_before<>sales_after or others_before<>others_after then raise exception 'Preservation assertion failed';end if;
 if (select count(*) from locations where business_id=business)<>3 or exists(select 1 from locations where business_id=business and kind<>'shop') then raise exception 'Expected exactly three shops';end if;
 if exists(select entry_id from journal_lines where business_id=business group by entry_id having sum(debit)<>sum(credit)) then raise exception 'Unbalanced journal';end if;
 perform _emit_event('settings.updated','locations',null,null,null,'Locations consolidated into Provo, Orem and Salt Lake; production runs at each shop.');
 insert into shop_merge_result values(jsonb_build_object('status','verified','locations',3,'stock_preserved',true,'costs_preserved',true,'journals_preserved',true,'sales_preserved',true,
  'map',(select jsonb_agg(to_jsonb(m)) from city_location_map m),'donuts',(select jsonb_agg(x) from(select l.name location,count(*) flavors,min(b.qty_on_hand) minimum,max(b.qty_on_hand) maximum,sum(b.qty_on_hand) total from inventory_balances b join items i on i.id=b.item_id join locations l on l.id=b.location_id where b.business_id=business and i.item_type='finished' and b.condition='fresh' group by l.name order by l.name)x)));
end $$;
select result from shop_merge_result;
