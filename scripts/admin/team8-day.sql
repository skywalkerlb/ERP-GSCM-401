-- Session-local helper: a day's RPC calls run together without thousands of network round trips.
create or replace function pg_temp.team8_day(p jsonb, d date) returns void language plpgsql as $$
declare loc jsonb; typ text; target bigint; supplier bigint; item jsonb; f jsonb; bill record;
 lines jsonb; transfer_lines jsonb; sale_items jsonb; waste_items jsonb;
 q numeric; goal numeric; qty numeric; po bigint; mo bigint;
begin
 for loc in select value from jsonb_array_elements(p->'locations') loop
  for typ in select unnest(array['raw','resale']) loop
   target:=(loc->>case when typ='raw' then 'kitchen' else 'shop' end)::bigint;
   supplier:=(p->'suppliers'->>case when typ='raw' then 'ING' else 'BEV' end)::bigint;
   lines:='[]';
   for item in select value from jsonb_array_elements(p->'purchased') where value->>'type'=typ loop
    select coalesce(sum(qty_on_hand),0) into q from inventory_balances where business_id=_active_business_id() and item_id=(item->>'id')::bigint and location_id=target;
    goal:=(item->>'goal')::numeric;qty:=ceil((goal-q)*1000)/1000;
    if qty>0 then lines:=lines||jsonb_build_array(jsonb_build_object('item_id',(item->>'id')::bigint,'qty',qty,'unit_cost',(item->>'cost')::numeric));end if;
   end loop;
   if jsonb_array_length(lines)>0 then
    po:=create_purchase_order(supplier,target,lines,p->>'run','sim',_ts_on(d,'04:10'));
    perform send_purchase_order(po,_ts_on(d,'04:15'));
    perform receive_purchase_order(po,target,d,null,_ts_on(d,'04:30'));
   end if;
  end loop;
  transfer_lines:='[]';sale_items:='[]';waste_items:='[]';
  for f in select value from jsonb_array_elements(p->'flavors') loop
   mo:=create_production_order((f->>'id')::bigint,(f->>'made')::numeric,d,(loc->>'kitchen')::bigint,null,_ts_on(d,'04:40'));
   perform start_production_order(mo,(f->>'made')::numeric,_ts_on(d,'04:45'));
   perform complete_production_order(mo,(f->>'made')::numeric,'[]',_ts_on(d,'05:30'));
   transfer_lines:=transfer_lines||jsonb_build_array(jsonb_build_object('item_id',(f->>'id')::bigint,'qty',(f->>'made')::numeric));
   sale_items:=sale_items||jsonb_build_array(jsonb_build_object('item_id',(f->>'id')::bigint,'qty',(f->>'sold')::numeric));
   waste_items:=waste_items||jsonb_build_array(jsonb_build_object('item_id',(f->>'id')::bigint,'qty',(f->>'made')::numeric-(f->>'sold')::numeric,'reason_code','OVERPROD'));
  end loop;
  perform create_transfer((loc->>'kitchen')::bigint,(loc->>'shop')::bigint,transfer_lines,true,null,_ts_on(d,'05:45'));
  for item in select value from jsonb_array_elements(p->'purchased') where value->>'type'='resale' loop
   sale_items:=sale_items||jsonb_build_array(jsonb_build_object('item_id',(item->>'id')::bigint,'qty',25));
  end loop;
  perform complete_sale((loc->>'shop')::bigint,sale_items,null,'{"method":"card"}',null,'history_batch',200,_ts_on(d,'13:45'));
  perform log_waste((loc->>'shop')::bigint,waste_items,p->>'run',_ts_on(d,'14:00'));
 end loop;
 -- Simulated supplier bills are paid by ACH five days after their 30-day terms.
 -- Only bills from this Team 8 import's suppliers are eligible.
 for bill in
  select b.id,b.amount-b.amount_paid as balance
    from ap_bills b join suppliers s on s.id=b.supplier_id
   where b.business_id=_active_business_id() and s.notes=p->>'run'
     and s.code in ('T8-ING','T8-BEV') and b.status='open'
     and b.due_date<=d-5 and b.amount>b.amount_paid
   order by b.due_date,b.id
 loop
  perform record_ap_payment(bill.id,bill.balance,d,'ach',_ts_on(d,'14:15'));
 end loop;
end $$;

