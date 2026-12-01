-- Stocked manufactured kits consume components when their planned build starts,
-- not when the finished kit is sold. Plan components from unstarted builds.
create or replace function _mrp_demand(p_start date, p_end date, p_forecast boolean)
returns table (item_id bigint, d date, qty numeric)
language sql stable set search_path = public as $$
  with parent as (
    select sl.item_id, greatest((so.requested_for at time zone 'America/Denver')::date, p_start) as d, sl.qty - sl.qty_fulfilled as qty
      from sales_orders so join so_lines sl on sl.so_id = so.id
     where so.status = 'placed' and sl.qty - sl.qty_fulfilled > 0
       and (so.requested_for at time zone 'America/Denver')::date <= p_end
    union all
    select df.item_id, df.forecast_date, df.qty from demand_forecasts df
     where p_forecast and df.run_id = (select id from forecast_runs order by as_of desc, id desc limit 1)
       and df.forecast_date between p_start and p_end
  ), exploded as (
    select p.item_id, p.d, p.qty from parent p
    union all
    select b.component_item_id, p.d, p.qty * b.qty_per
      from parent p join items i on i.id = p.item_id
      join bom_lines b on b.parent_item_id = p.item_id
     where not (i.item_type = 'kit' and i.is_manufactured)
    union all
    select b.component_item_id, greatest(po.due_date, p_start), po.qty_planned * b.qty_per
      from production_orders po join items i on i.id = po.item_id
      join bom_lines b on b.parent_item_id = po.item_id
     where po.status = 'planned' and i.item_type = 'kit' and i.is_manufactured and po.due_date <= p_end
  )
  select e.item_id, e.d, sum(e.qty) from exploded e
    join items i on i.id = e.item_id and i.is_purchasable and i.is_active
   group by 1, 2
$$;
