-- Optional per-business shop production. Existing businesses keep central production.
alter table public.app_settings add column produce_at_shops boolean not null default false;
alter table public.transfers add column is_location_merge boolean not null default false;
alter table public.transfers drop constraint transfers_check;
alter table public.transfers add constraint transfers_distinct_locations check(from_location_id<>to_location_id or is_location_merge);

create function public._shop_production() returns boolean language sql stable set search_path=public as $$
 select coalesce((select produce_at_shops from app_settings where business_id=_active_business_id() and id=1),false)
$$;
revoke all on function public._shop_production() from public,anon;
grant execute on function public._shop_production() to authenticated,service_role,glazed_executor;

create function public._enforce_shop_location() returns trigger language plpgsql set search_path=public as $$
begin
 if _shop_production() and new.kind<>'shop' then raise exception 'This business produces at its shops. Add a shop location.' using errcode='22023';end if;
 return new;
end $$;
revoke all on function public._enforce_shop_location() from public,anon,authenticated;
create trigger enforce_shop_location before insert or update of kind on public.locations for each row execute function public._enforce_shop_location();

create or replace function _create_mo(
  p_item bigint, p_qty numeric, p_due date, p_location bigint, p_bake_plan bigint, p_at timestamptz
) returns bigint
language plpgsql
set search_path = public
as $$
declare
  v_loc bigint := p_location;
  v_id  bigint;
  v_no  text;
begin
  if v_loc is null then
    select id into v_loc from locations where business_id=_active_business_id() and kind=case when _shop_production() then 'shop'::location_kind else 'kitchen'::location_kind end and is_active order by id limit 1;
  end if;
  if v_loc is null or not exists(select 1 from locations where business_id=_active_business_id() and id=v_loc and is_active and (not _shop_production() or kind='shop')) then
    raise exception 'Choose an active production location for this business.';end if;
  if not exists (select 1 from items where id = p_item and is_manufactured and is_active) then
    raise exception 'This item is not made in-house.'; end if;
  if not exists (select 1 from bom_lines where parent_item_id = p_item) then
    raise exception 'Add a recipe (BOM) for this item before scheduling production.'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'Planned quantity must be more than 0.'; end if;
  if p_due is null then raise exception 'Choose a due date.'; end if;
  v_no := _next_doc_no('MO');
  insert into production_orders (mo_number, item_id, location_id, qty_planned, due_date, bake_plan_id, created_at, created_by)
  values (v_no, p_item, v_loc, p_qty, p_due, p_bake_plan, _now(p_at), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create or replace function release_bake_plan(p_plan_id bigint, p_at timestamptz default null) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  pl      bake_plans%rowtype;
  v_k     bigint;
  r       record;
  v_mos   bigint[] := '{}';
  v_trfs  bigint[] := '{}';
begin
  perform _require_role('{baker}');
  select * into pl from bake_plans where id = p_plan_id for update;
  if not found then raise exception 'Bake plan not found.'; end if;
  if pl.status <> 'draft' then raise exception '% is already released.', pl.plan_no; end if;
  if _shop_production() then
    for r in select item_id,location_id,sum(final_qty) qty from bake_plan_lines where plan_id=p_plan_id and final_qty>0 group by item_id,location_id order by location_id,item_id loop
      v_mos:=v_mos||_create_mo(r.item_id,r.qty,pl.plan_date,r.location_id,p_plan_id,p_at);
    end loop;
    update bake_plans set status='released',released_at=_now(p_at) where id=p_plan_id;
    perform _emit_event('bakeplan.released','bake_plan',p_plan_id,null,null,pl.plan_no||' released: '||coalesce(array_length(v_mos,1),0)||' production orders at shops',p_at);
    return jsonb_build_object('plan_id',p_plan_id,'mo_ids',to_jsonb(v_mos),'transfer_ids','[]'::jsonb);
  end if;
  select id into v_k from locations where kind = 'kitchen' and is_active order by id limit 1;
  if v_k is null then raise exception 'Add a kitchen location first.'; end if;

  for r in select item_id, sum(final_qty) as qty from bake_plan_lines where plan_id = p_plan_id and final_qty > 0 group by 1 order by 1 loop
    v_mos := v_mos || _create_mo(r.item_id, r.qty, pl.plan_date, v_k, p_plan_id, p_at);
  end loop;
  for r in select location_id,
                  jsonb_agg(jsonb_build_object('item_id', item_id, 'qty', final_qty) order by item_id) as lines
             from bake_plan_lines where plan_id = p_plan_id and final_qty > 0 group by 1 order by 1 loop
    v_trfs := v_trfs || _create_transfer(v_k, r.location_id, r.lines, p_plan_id, p_at);
  end loop;
  update bake_plans set status = 'released', released_at = _now(p_at) where id = p_plan_id;
  perform _emit_event('bakeplan.released', 'bake_plan', p_plan_id, null, null,
    pl.plan_no || ' released: ' || coalesce(array_length(v_mos, 1), 0) || ' production orders, '
      || coalesce(array_length(v_trfs, 1), 0) || ' transfers', p_at);
  return jsonb_build_object('plan_id', p_plan_id, 'mo_ids', to_jsonb(v_mos), 'transfer_ids', to_jsonb(v_trfs));
end $$;

create function auto_replenish_at_location(
  p_location_id bigint,
  p_use_rop boolean default true, p_use_mrp boolean default true, p_horizon_days int default 7, p_at timestamptz default null
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_ship   bigint;
  g        record;
  v_po     bigint;
  v_out    jsonb := '[]';
begin
  perform _require_role('{}');
  if _shop_production() then
    select id into v_ship from locations where business_id=_active_business_id() and id=p_location_id and is_active and kind='shop';
    if v_ship is null then raise exception 'Choose an active receiving shop for these purchase orders.';end if;
  else
    select id into v_ship from locations where business_id=_active_business_id() and kind='kitchen' and is_active order by id limit 1;
    if v_ship is null then raise exception 'Add a kitchen location before running auto-replenish.';end if;
  end if;

  for g in
    select supplier_id, supplier_name,
           jsonb_agg(jsonb_build_object('item_id', item_id, 'sku', sku, 'name', name, 'qty', qty, 'unit_cost', unit_cost,
                       'line_total', line_total, 'source', source) order by name) as lines
      from replenish_suggestions(p_use_rop, p_use_mrp, p_horizon_days)
     where not has_open_draft and qty > 0
     group by supplier_id, supplier_name
     order by supplier_name
  loop
    v_po := _create_po(g.supplier_id, v_ship,
              (select jsonb_agg(jsonb_build_object('item_id', (l->>'item_id')::bigint, 'qty', (l->>'qty')::numeric)) from jsonb_array_elements(g.lines) l),
              'Auto-replenish', 'auto_replenish', p_at);
    v_out := v_out || jsonb_build_object(
      'po_id', v_po, 'po_number', (select po_number from purchase_orders where id = v_po),
      'supplier_id', g.supplier_id, 'supplier', g.supplier_name,
      'total', (select total from purchase_orders where id = v_po), 'lines', g.lines);
  end loop;
  return v_out;
end $$;

create or replace function public.auto_replenish(p_use_rop boolean default true,p_use_mrp boolean default true,p_horizon_days int default 7,p_at timestamptz default null) returns jsonb language plpgsql security definer set search_path=public as $$
begin return auto_replenish_at_location(null,p_use_rop,p_use_mrp,p_horizon_days,p_at);end $$;
revoke all on function public.auto_replenish_at_location(bigint,boolean,boolean,int,timestamptz) from public,anon;
grant execute on function public.auto_replenish_at_location(bigint,boolean,boolean,int,timestamptz) to authenticated,service_role;
-- PostgreSQL requires CREATE on the containing schema to accept ownership.
-- Restore the exact prior schema privilege within this migration transaction.
do $$declare had_create boolean:=has_schema_privilege('glazed_executor','public','CREATE');begin
 if not had_create then grant create on schema public to glazed_executor;end if;
 alter function public.auto_replenish_at_location(bigint,boolean,boolean,int,timestamptz) owner to glazed_executor;
 if not had_create then revoke create on schema public from glazed_executor;end if;
end $$;

create or replace view v_item_availability with (security_invoker = true) as
with locs as (
  select id, code, name, kind from locations where is_active
), bal as (
  select item_id, location_id,
         sum(qty_on_hand) as total,
         coalesce(sum(qty_on_hand) filter (where condition = 'fresh'), 0) as fresh,
         coalesce(sum(qty_on_hand) filter (where condition = 'day_old'), 0) as day_old
    from inventory_balances group by 1, 2
), kit_stock as (   -- a kit is only as available as its scarcest component
  select b.parent_item_id as item_id, l.id as location_id,
         floor(min(coalesce(bl.total, 0) / b.qty_per)) as total
    from bom_lines b
    join items k on k.id = b.parent_item_id and k.item_type = 'kit' and not k.is_manufactured
    cross join locs l
    left join bal bl on bl.item_id = b.component_item_id and bl.location_id = l.id
   group by 1, 2
), stock as (
  select bal.item_id, bal.location_id, bal.total, bal.fresh, bal.day_old from bal join items i on i.id = bal.item_id where i.item_type <> 'kit' or i.is_manufactured
  union all
  select item_id, location_id, total, total, 0 from kit_stock
), alloc as (
  select sl.item_id, so.location_id, sum(sl.qty - sl.qty_fulfilled) as qty
    from sales_orders so join so_lines sl on sl.so_id = so.id
   where so.status = 'placed' group by 1, 2
), onord as (
  select pl.item_id, po.ship_to_location_id as location_id,
         sum(pl.qty_ordered - pl.qty_received - pl.qty_cancelled) as qty
    from po_lines pl join purchase_orders po on po.id = pl.po_id and po.status = 'sent'
   where pl.qty_ordered - pl.qty_received - pl.qty_cancelled > 0 group by 1, 2
), base as (
  select i.id as item_id, i.sku, i.name, i.category, i.item_type, i.uom, i.reorder_point,
         i.is_manufactured, i.is_purchasable, i.lead_time_days,
         l.id as location_id, l.code as location_code, l.name as location_name, l.kind as location_kind,
         coalesce(st.total, 0) as on_hand, coalesce(st.fresh, 0) as on_hand_fresh, coalesce(st.day_old, 0) as on_hand_day_old,
         coalesce(al.qty, 0) as allocated,
         coalesce(st.total, 0) - coalesce(al.qty, 0) as available,
         greatest(0, coalesce(al.qty, 0) - coalesce(st.total, 0)) as backordered,
         coalesce(oo.qty, 0) as on_order
    from items i
    cross join locs l
    left join stock st on st.item_id = i.id and st.location_id = l.id
    left join alloc al on al.item_id = i.id and al.location_id = l.id
    left join onord oo on oo.item_id = i.id and oo.location_id = l.id
   where i.is_active
)
select b.item_id, b.sku, b.name, b.category, b.item_type, b.uom, b.location_id, b.location_code, b.location_name, b.location_kind,
       b.on_hand, b.on_hand_fresh, b.on_hand_day_old, b.allocated, b.available, b.backordered, b.on_order,
       b.reorder_point,
       case
         when b.available > 0 then _today()
         when b.item_type = 'kit' and not b.is_manufactured then _today() + coalesce((select max(c.lead_time_days) from bom_lines bm join items c on c.id = bm.component_item_id
                                                             where bm.parent_item_id = b.item_id), 1)
         when b.is_manufactured then
           coalesce((select greatest(min(po.due_date), _today()) from production_orders po
                      where po.item_id = b.item_id and (not _shop_production() or po.location_id=b.location_id) and po.status in ('planned', 'in_progress') having count(*) > 0), _today() + 1)
         else coalesce(
           (select min(x.adj_date) from (
              select y.adj_date, sum(y.rem) over (order by y.adj_date, y.line_id) as cum
                from (select pl.id as line_id, pl.qty_ordered - pl.qty_received - pl.qty_cancelled as rem,
                             greatest(coalesce(pl.expected_on, po.expected_on), _today())
                               + case when b.location_kind = 'shop' and po.ship_to_location_id <> b.location_id then 1 else 0 end as adj_date
                        from po_lines pl join purchase_orders po on po.id = pl.po_id and po.status = 'sent'
                       where pl.item_id = b.item_id and pl.qty_ordered - pl.qty_received - pl.qty_cancelled > 0) y) x
             where x.cum >= greatest(0.001, -b.available + 0.001)),
           _today() + b.lead_time_days + case when b.location_kind = 'shop' and not _shop_production() then 1 else 0 end)
       end as est_available_date
  from base b;

-- CREATE OR REPLACE above retains existing executor ownership.
notify pgrst,'reload schema';
