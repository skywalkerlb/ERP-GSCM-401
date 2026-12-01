-- One-time Team 8 finished-stock addition. Default is a rollback rehearsal.
-- Apply only by changing the final ROLLBACK to COMMIT in a reviewed private copy.
begin;
set local role postgres;
set local lock_timeout='10s';
set local statement_timeout='120s';
select set_config('glazed.business_id','00000000-0000-4000-8000-000000000001',true);
create temporary table donut_stock_result(result jsonb) on commit drop;
do $$
declare
 business constant uuid := '00000000-0000-4000-8000-000000000001';
 marker constant text := 'team8-donuts-30-per-flavor-20261201-v1';
 stamp timestamptz := now();
 city text; shop bigint; kitchen bigint; mo bigint; trf bigint; item record;
 transfer_items jsonb; inherited boolean; needs_auth boolean; before_inv bigint; before_j bigint;
 foreign_before text; foreign_after text;
begin
 perform pg_advisory_xact_lock(84012026);
 perform 1 from businesses where id=business and name='Glazed Team 8' for update;
 if not found then raise exception 'Exact Team 8 business not found'; end if;
 if exists(select 1 from inventory_transactions where business_id=business and note=marker) then
  insert into donut_stock_result values(jsonb_build_object('status','already applied','run',marker));return;
 end if;
 create temporary table stock_before on commit drop as
  select b.* from inventory_balances b where b.business_id=business;
 select coalesce(max(id),0) into before_inv from inventory_transactions;
 select coalesce(max(id),0) into before_j from journal_entries;
 select md5(coalesce(string_agg(md5(to_jsonb(b)::text),'' order by md5(to_jsonb(b)::text)),'')) into foreign_before from inventory_balances b where business_id<>business;
 select pg_has_role('glazed_executor','anon','MEMBER'),not has_schema_privilege('glazed_executor','auth','USAGE') into inherited,needs_auth;
 if needs_auth then
  if inherited or exists(select 1 from pg_policies where schemaname='public' and 'anon'=any(roles)) then raise exception 'Review executor permissions before proceeding';end if;
  grant anon to glazed_executor;
  if not has_schema_privilege('glazed_executor','auth','USAGE') then raise exception 'Temporary Auth access unavailable';end if;
 end if;
 if (select count(*) from items where business_id=business and sku in ('T8-D-GLAZED','T8-D-BLUEBERRY','T8-D-FROSTED','T8-D-COOKIES','T8-D-APPLE','T8-D-GINGER','T8-D-HONEY') and is_active and is_manufactured)<>7 then raise exception 'Expected seven active donut recipes';end if;
 foreach city in array array['Provo','Orem','Salt Lake'] loop
  select id into strict shop from locations where business_id=business and name=city and kind='shop' and is_active;
  select id into strict kitchen from locations where business_id=business and name=city||' Kitchen' and kind='kitchen' and is_active;
  transfer_items:='[]';
  for item in select id from items where business_id=business and sku in ('T8-D-GLAZED','T8-D-BLUEBERRY','T8-D-FROSTED','T8-D-COOKIES','T8-D-APPLE','T8-D-GINGER','T8-D-HONEY') order by id loop
   mo:=create_production_order(item.id,30,(stamp at time zone 'America/Denver')::date,kitchen,null,stamp);
   perform start_production_order(mo,30,stamp);
   perform complete_production_order(mo,30,'[]',stamp);
   transfer_items:=transfer_items||jsonb_build_array(jsonb_build_object('item_id',item.id,'qty',30));
  end loop;
  trf:=create_transfer(kitchen,shop,transfer_items,true,null,stamp);
  if exists(select 1 from items i left join inventory_balances b on b.item_id=i.id and b.location_id=shop and b.condition='fresh' left join stock_before prior on prior.item_id=i.id and prior.location_id=shop and prior.condition='fresh' where i.business_id=business and i.sku like 'T8-D-%' and coalesce(b.qty_on_hand,0)<>coalesce(prior.qty_on_hand,0)+30) then raise exception 'Expected 30 added per flavor at %',city;end if;
 end loop;
 update inventory_transactions set note=marker where business_id=business and id>before_inv;
 if (select coalesce(sum(qty_delta),0) from inventory_transactions t join items i on i.id=t.item_id join locations l on l.id=t.location_id where t.business_id=business and t.id>before_inv and i.item_type='finished' and l.kind='shop')<>630 then raise exception 'Expected 630 finished donuts added';end if;
 if exists(select entry_id from journal_lines where business_id=business and entry_id>before_j group by entry_id having sum(debit)<>sum(credit)) then raise exception 'Unbalanced journal';end if;
 if exists(select 1 from inventory_balances where business_id=business and qty_on_hand<0) then raise exception 'Negative stock';end if;
 select md5(coalesce(string_agg(md5(to_jsonb(b)::text),'' order by md5(to_jsonb(b)::text)),'')) into foreign_after from inventory_balances b where business_id<>business;
 if foreign_before<>foreign_after then raise exception 'Other-business stock changed';end if;
 if needs_auth then revoke anon from glazed_executor;end if;
 if pg_has_role('glazed_executor','anon','MEMBER')<>inherited then raise exception 'Executor membership not restored';end if;
 insert into donut_stock_result values(jsonb_build_object('status','verified','run',marker,'donuts_added',630,'production_orders',21,'transfers',3,'stock',(select jsonb_agg(x) from(select l.name location,i.name flavor,b.qty_on_hand quantity from inventory_balances b join locations l on l.id=b.location_id join items i on i.id=b.item_id where b.business_id=business and l.name in ('Provo','Orem','Salt Lake') and l.kind='shop' and i.sku like 'T8-D-%' and b.condition='fresh' order by l.name,i.name)x)));
end $$;
select result from donut_stock_result;
rollback;
select 'Rollback rehearsal completed; all internal assertions passed' status;
