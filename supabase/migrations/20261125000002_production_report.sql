-- Report orders by creation date; quality metrics are calculated separately per item.
create or replace function production_report(p_from date, p_to date) returns jsonb
language sql stable set search_path = public as $$
  with selected as (
    select po.*, i.sku, i.name, i.uom, l.name as location_name,
      (po.finished_at at time zone 'America/Denver')::date as fin_date,
      extract(epoch from (po.finished_at - po.started_at)) / 3600.0 as cycle_hours
    from production_orders po join items i on i.id = po.item_id
    join locations l on l.id = po.location_id
    where (po.created_at at time zone 'America/Denver')::date between p_from and p_to
  ), completed as (select * from selected where status = 'completed'),
  item_totals as (
    select item_id, max(sku) as sku, max(name) as name, max(uom) as uom, count(*) as orders,
      sum(qty_planned) as planned, sum(qty_started) as started, sum(qty_good) as good,
      sum(qty_scrapped) as scrapped, sum(qty_reworked) as reworked, sum(issued_value) as issued
    from completed group by item_id
  )
  select jsonb_build_object(
    'completed_orders', (select count(*) from completed),
    'by_item', coalesce((select jsonb_agg(jsonb_build_object(
      'item_id', item_id, 'sku', sku, 'name', name, 'uom', uom, 'orders', orders,
      'qty_started', started, 'qty_good', good, 'qty_scrapped', scrapped, 'qty_reworked', reworked,
      'yield', good / nullif(started, 0), 'scrap_rate', scrapped / nullif(started, 0),
      'first_pass_yield', (good - reworked) / nullif(started, 0),
      'schedule_attainment', good / nullif(planned, 0), 'cost_per_unit', issued / nullif(good, 0)
    ) order by name) from item_totals), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
      'mo_id', id, 'mo_number', mo_number, 'name', name, 'sku', sku, 'uom', uom,
      'location_name', location_name, 'status', status, 'created_at', created_at,
      'started_at', started_at, 'finished_at', finished_at, 'due_date', due_date,
      'qty_planned', qty_planned, 'qty_started', qty_started, 'qty_good', qty_good,
      'qty_scrapped', qty_scrapped, 'qty_reworked', qty_reworked,
      'yield', case when status = 'completed' then qty_good / nullif(qty_started, 0) end,
      'cycle_hours', cycle_hours
    ) order by created_at desc, id desc) from selected), '[]'::jsonb)
  )
$$;
