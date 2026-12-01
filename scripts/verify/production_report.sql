-- Test inclusive creation-date selection and per-item completed metrics; always rolls back.
begin;
do $$
declare
 prefix text := 'REPORT-' || gen_random_uuid()::text; loc bigint; a bigint; b bigint; report jsonb; item jsonb;
begin
 insert into locations(code,name,kind) values(prefix,'Report shop','shop') returning id into loc;
 insert into items(sku,name,item_type,uom) values(prefix || '-A','Report each','finished','each') returning id into a;
 insert into items(sku,name,item_type,uom) values(prefix || '-B','Report pounds','raw','lb') returning id into b;
 insert into production_orders(mo_number,item_id,location_id,status,qty_planned,qty_started,qty_good,qty_scrapped,qty_reworked,due_date,created_at,started_at,finished_at,issued_value) values
 (prefix || '-1',a,loc,'completed',10,10,8,2,1,'2030-02-02','2030-02-01 12:00+00','2030-02-01 13:00+00','2030-02-03 13:00+00',100),
 (prefix || '-2',b,loc,'completed',5,5,5,0,0,'2030-02-02','2030-02-03 05:00+00','2030-02-03 06:00+00','2030-02-03 07:00+00',25),
 (prefix || '-3',a,loc,'planned',4,0,0,0,0,'2030-02-02','2030-02-02 12:00+00',null,null,0),
 (prefix || '-4',a,loc,'cancelled',4,0,0,0,0,'2030-02-02','2030-02-02 12:00+00',null,null,0),
 (prefix || '-5',a,loc,'completed',9,9,9,0,0,'2030-02-04','2030-02-03 08:00+00','2030-02-03 09:00+00','2030-02-03 10:00+00',10);
 report := production_report('2030-02-01','2030-02-02');
 if jsonb_array_length(report->'orders') <> 4 or (report->>'completed_orders')::int <> 2 or jsonb_array_length(report->'by_item') <> 2 then
  raise exception 'Date boundary or status selection failed: %',report;
 end if;
 select value into item from jsonb_array_elements(report->'by_item') where (value->>'item_id')::bigint=a;
 if (item->>'qty_started')::numeric <> 10 or (item->>'yield')::numeric <> 0.8 or (item->>'first_pass_yield')::numeric <> 0.7 then
  raise exception 'Completed item metrics were incorrect: %',item;
 end if;
 raise notice 'PASS: creation dates, statuses and per-item production metrics';
end $$;
rollback;
