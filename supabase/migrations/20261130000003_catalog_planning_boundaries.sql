-- Keep catalog capacity and inventory estimates in separate planning stages.
-- Inlining both expands the tenant-RLS inventory tree into a pathological plan
-- as shops/items are added. Compute capacity once, and estimates only for items
-- without available stock. Signature, executor ownership and grants are retained.
create or replace function get_catalog_availability()
returns table (
  location_id bigint, location_code text, location_name text, item_id bigint, sku text, name text,
  category text, list_price numeric, available_qty numeric, in_stock boolean, est_available_date date
)
language sql stable security definer
set search_path = public
as $$
  with fresh as (
    select b.item_id, b.location_id, sum(b.qty_on_hand) as qty
      from inventory_balances b where b.condition = 'fresh' group by 1, 2
  ), open_lines as (
    select sl.item_id, so.location_id, sl.qty - sl.qty_fulfilled as qty, i.item_type, i.is_manufactured
      from sales_orders so join so_lines sl on sl.so_id = so.id
      join items i on i.id = sl.item_id
     where so.status = 'placed' and sl.qty > sl.qty_fulfilled
  ), allocated_stock as (
    select r.item_id, r.location_id, sum(r.qty) as qty from (
      select o.item_id, o.location_id, o.qty from open_lines o where (o.item_type <> 'kit' or o.is_manufactured)
      union all
      select b.component_item_id, o.location_id, o.qty * b.qty_per
        from open_lines o join bom_lines b on b.parent_item_id = o.item_id where o.item_type = 'kit' and not o.is_manufactured
    ) r group by 1, 2
  ), capacity as materialized (
    select l.id as location_id, l.code as location_code, l.name as location_name,
           i.id as item_id, i.sku, i.name, i.category, i.list_price,
           case when i.item_type = 'kit' and not i.is_manufactured then coalesce((
             select floor(min(greatest(0, coalesce(cf.qty, 0) - coalesce(ca.qty, 0)) / b.qty_per))
               from bom_lines b
               left join fresh cf on cf.item_id = b.component_item_id and cf.location_id = l.id
               left join allocated_stock ca on ca.item_id = b.component_item_id and ca.location_id = l.id
              where b.parent_item_id = i.id
           ), 0) else greatest(0, coalesce(f.qty, 0) - coalesce(a.qty, 0)) end as qty
      from locations l cross join items i
      left join fresh f on f.item_id = i.id and f.location_id = l.id
      left join allocated_stock a on a.item_id = i.id and a.location_id = l.id
     where l.kind = 'shop' and l.is_active and i.is_sellable and i.is_active
  ), estimates as materialized (
    select a.item_id,a.location_id,a.est_available_date
      from v_item_availability a
      join capacity c on c.item_id=a.item_id and c.location_id=a.location_id
     where c.qty <= 0
  )
  select c.location_id, c.location_code, c.location_name, c.item_id, c.sku, c.name,
         c.category, c.list_price, c.qty, c.qty > 0,
         case when c.qty > 0 then _today()
              else greatest(a.est_available_date, _today() + 1) end
    from capacity c
    left join estimates a on a.item_id = c.item_id and a.location_id = c.location_id
   order by c.location_name, c.category, c.name
$$;
