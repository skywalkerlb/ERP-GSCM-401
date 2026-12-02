-- Sum daily direct and component usage before filling missing item/day pairs with zeros.
create or replace view public.v_item_daily_usage with (security_invoker=true) as
with bounds as materialized (
  select (select _today()) as today,usage_window_days as days from app_settings where id=1
), direct as materialized (
  select item_id,usage_date,sum(qty) as qty from (
    select l.item_id,s.business_date as usage_date,l.qty
      from sales s join sale_lines l on l.sale_id=s.id cross join bounds b
     where s.business_date>=b.today-b.days and s.business_date<b.today
    union all
    select l.item_id,r.business_date,-l.qty
      from returns r join return_lines l on l.return_id=r.id cross join bounds b
     where l.disposition='restock' and r.business_date>=b.today-b.days and r.business_date<b.today
  ) movements group by item_id,usage_date
), daily as materialized (
  select item_id,usage_date,sum(qty) as qty from (
    select item_id,usage_date,qty from direct
    union all
    select bom.component_item_id,d.usage_date,d.qty*bom.qty_per from direct d
      join bom_lines bom on bom.parent_item_id=d.item_id
  ) usage group by item_id,usage_date
), calendar as materialized (
  select i.id as item_id,b.today-offset_days as usage_date
    from items i cross join bounds b cross join lateral generate_series(1,b.days) offset_days
   where i.is_active
)
select c.item_id,c.usage_date,coalesce(d.qty,0)::numeric(14,3) as qty
  from calendar c left join daily d using(item_id,usage_date);
