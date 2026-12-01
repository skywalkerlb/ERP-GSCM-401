-- Production at active locations; manufactured kits sell from stock.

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
  if v_loc is null then select id into v_loc from locations where kind = 'kitchen' and is_active order by id limit 1; end if;
  if v_loc is null or not exists (select 1 from locations where id = v_loc and is_active) then
    raise exception 'Choose an active production location.'; end if;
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

create or replace function _post_sale(
  p_location bigint, p_lines jsonb, p_order_discount jsonb, p_payment jsonb, p_customer bigint,
  p_channel text, p_at timestamptz, p_so_id bigint default null, p_ticket_count int default 1,
  p_price_override boolean default false
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_at      timestamptz := _now(p_at);
  v_loc     locations%rowtype;
  v_set     app_settings%rowtype;
  v_sale    bigint;
  v_receipt text;
  v_need    jsonb;
  v_ids     bigint[];
  v_sub     numeric;
  v_ldisc   numeric;
  v_base    numeric;
  v_odisc   numeric := 0;
  v_alloc   numeric;
  v_left    numeric;
  v_remain_base numeric;
  v_net     numeric;
  v_tax     numeric;
  v_total   numeric;
  v_method  text := coalesce(p_payment->>'method', 'card');
  v_tender  numeric;
  v_change  numeric := 0;
  v_cogs    numeric := 0;
  v_line_cogs numeric;
  v_j       bigint;
  r         record;
  c         record;
  v_nlines  int;
  v_units   numeric;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add at least one item to the sale.';
  end if;
  select * into v_loc from locations where id = p_location and is_active;
  if not found then raise exception 'Unknown location.'; end if;
  if v_loc.kind <> 'shop' then raise exception 'Sales can only be rung up at a shop, not %.', v_loc.name; end if;
  if v_method not in ('cash', 'card', 'other') then raise exception 'Payment method must be cash, card or other.'; end if;
  select * into v_set from app_settings where id = 1;

  -- validate lines
  for r in
    select (e->>'item_id')::bigint as item_id, (e->>'qty')::numeric as qty,
           coalesce(e->>'condition', 'fresh') as cond, coalesce((e->>'discount_pct')::numeric, 0) as dpct
      from jsonb_array_elements(p_lines) e
  loop
    if r.item_id is null then raise exception 'Every line needs an item.'; end if;
    if r.qty is null or r.qty <= 0 then raise exception 'Quantity must be at least 1 (or more than 0).'; end if;
    if r.cond not in ('fresh', 'day_old') then raise exception 'Condition must be fresh or day_old.'; end if;
    if r.dpct < 0 or r.dpct > 100 then raise exception 'Line discount must be between 0 and 100 percent.'; end if;
    if not exists (select 1 from items i where i.id = r.item_id and i.is_sellable and i.is_active) then
      raise exception 'Item % cannot be sold.', r.item_id;
    end if;
    if r.cond = 'day_old' and not exists (select 1 from items i where i.id = r.item_id and i.item_type = 'finished') then
      raise exception 'Only finished donuts can be sold as day-old.';
    end if;
  end loop;

  -- lock every item involved (kits include their components), in sorted id order
  select array_agg(distinct x order by x) into v_ids from (
    select (e->>'item_id')::bigint as x from jsonb_array_elements(p_lines) e
    union
    select b.component_item_id from jsonb_array_elements(p_lines) e
      join bom_lines b on b.parent_item_id = (e->>'item_id')::bigint
      join items k on k.id = b.parent_item_id and k.item_type = 'kit' and not k.is_manufactured) q;
  perform _lock_items(v_ids);

  -- document header
  v_receipt := _next_doc_no('RCPT');
  insert into sales (receipt_no, location_id, business_date, sold_at, cashier_id, customer_id, channel, ticket_count,
                     tax_rate, payment_method, sales_order_id, created_by)
  values (v_receipt, p_location, _bdate(v_at), v_at, auth.uid(), p_customer, p_channel, greatest(coalesce(p_ticket_count, 1), 1),
          v_loc.tax_rate, v_method, p_so_id, auth.uid())
  returning id into v_sale;

  -- lines at server-side prices
  insert into sale_lines (sale_id, item_id, condition, qty, unit_price, discount_amt, line_net)
  select v_sale, i.id, s.cond, s.qty, pr.price, d.disc, d.gross - d.disc
    from (select (e->>'item_id')::bigint as item_id, (e->>'qty')::numeric as qty,
                 coalesce(e->>'condition', 'fresh')::stock_condition as cond,
                 coalesce((e->>'discount_pct')::numeric, 0) as dpct,
                 (e->>'unit_price')::numeric as uprice, ord
            from jsonb_array_elements(p_lines) with ordinality t(e, ord)) s
    join items i on i.id = s.item_id
    cross join lateral (select case when p_price_override and s.uprice is not null then s.uprice
                                    when s.cond = 'day_old' then round(i.list_price * (1 - v_set.day_old_markdown_pct), 2)
                                    else i.list_price end as price) pr
    cross join lateral (select round(s.qty * pr.price, 2) as gross) g
    cross join lateral (select g.gross, round(g.gross * s.dpct / 100, 2) as disc) d
   order by s.ord;

  -- stock check (kits explode into components)
  select coalesce(jsonb_agg(jsonb_build_object('item_id', q.item_id, 'condition', q.cond, 'qty', q.qty)), '[]') into v_need from (
    select sl.item_id, sl.condition::text as cond, sl.qty
      from sale_lines sl join items i on i.id = sl.item_id
     where sl.sale_id = v_sale and (i.item_type <> 'kit' or i.is_manufactured)
    union all
    select b.component_item_id, 'fresh', sl.qty * b.qty_per
      from sale_lines sl join items i on i.id = sl.item_id and i.item_type = 'kit' and not i.is_manufactured
      join bom_lines b on b.parent_item_id = sl.item_id
     where sl.sale_id = v_sale) q;
  perform _check_stock(p_location, v_need);

  -- order-level discount, allocated across lines in proportion (last line takes the rounding remainder)
  select sum(round(unit_price * qty, 2) - discount_amt) into v_base from sale_lines where sale_id = v_sale;
  if p_order_discount is not null and jsonb_typeof(p_order_discount) = 'object' and (p_order_discount->>'value') is not null then
    if p_order_discount->>'type' = 'pct' then
      if (p_order_discount->>'value')::numeric < 0 or (p_order_discount->>'value')::numeric > 100 then
        raise exception 'Order discount must be between 0 and 100 percent.'; end if;
      v_odisc := round(v_base * (p_order_discount->>'value')::numeric / 100, 2);
    elsif p_order_discount->>'type' in ('amount', 'amt', 'fixed') then
      if (p_order_discount->>'value')::numeric < 0 then raise exception 'Discount cannot be negative.'; end if;
      v_odisc := least(round((p_order_discount->>'value')::numeric, 2), v_base);
    else
      raise exception 'Order discount type must be pct or amount.';
    end if;
  end if;
  if v_odisc > 0 and v_base > 0 then
    v_left := v_odisc;
    v_remain_base := v_base;
    for r in select id, (round(unit_price * qty, 2) - discount_amt) as base from sale_lines where sale_id = v_sale order by id loop
      v_alloc := case when v_remain_base - r.base <= 0 then v_left
                      else least(round(v_odisc * r.base / v_base, 2), v_left, r.base) end;
      v_left := v_left - v_alloc;
      v_remain_base := v_remain_base - r.base;
      update sale_lines set discount_amt = discount_amt + v_alloc, line_net = line_net - v_alloc where id = r.id;
    end loop;
  end if;

  select sum(round(unit_price * qty, 2)), sum(discount_amt) into v_sub, v_ldisc from sale_lines where sale_id = v_sale;
  v_net   := v_sub - v_ldisc;
  v_tax   := round(v_net * v_loc.tax_rate, 2);
  v_total := v_net + v_tax;
  if v_method = 'cash' then
    v_tender := coalesce((p_payment->>'tendered')::numeric, v_total);
    if v_tender < v_total then
      raise exception 'Cash tendered ($%) is less than the total ($%).', to_char(v_tender, 'FM999990.00'), to_char(v_total, 'FM999990.00');
    end if;
    v_change := v_tender - v_total;
  else
    v_tender := v_total;
  end if;

  -- post stock out at weighted average cost
  for r in select sl.id, sl.item_id, sl.condition, sl.qty, i.item_type, i.is_manufactured
             from sale_lines sl join items i on i.id = sl.item_id where sl.sale_id = v_sale order by sl.id loop
    v_line_cogs := 0;
    if r.item_type = 'kit' and not r.is_manufactured then
      for c in select b.component_item_id, round(r.qty * b.qty_per, 3) as q
                 from bom_lines b where b.parent_item_id = r.item_id order by b.component_item_id loop
        continue when c.q = 0;
        select v_line_cogs + abs(x.value_delta) into v_line_cogs
          from _post_inventory(c.component_item_id, p_location, 'fresh', -c.q, 'sale', null, 'sale', v_sale, r.id, null, v_at) x;
      end loop;
    else
      select abs(x.value_delta) into v_line_cogs
        from _post_inventory(r.item_id, p_location, r.condition, -r.qty, 'sale', null, 'sale', v_sale, r.id, null, v_at) x;
    end if;
    update sale_lines set cogs_total = v_line_cogs, unit_cost = round(v_line_cogs / qty, 4) where id = r.id;
    v_cogs := v_cogs + v_line_cogs;
  end loop;

  update sales set subtotal = v_sub, discount_total = v_ldisc, tax_total = v_tax, total = v_total,
                   tendered = v_tender, change_due = v_change
   where id = v_sale;

  v_j := _post_journal(_bdate(v_at), 'sale', v_sale, 'Sale ' || v_receipt, jsonb_build_array(
    jsonb_build_object('account', '1000', 'location_id', p_location, 'debit', v_total, 'credit', 0),
    jsonb_build_object('account', '4200', 'location_id', p_location, 'debit', v_ldisc, 'credit', 0),
    jsonb_build_object('account', '4000', 'location_id', p_location, 'debit', 0, 'credit', v_sub),
    jsonb_build_object('account', '2100', 'location_id', p_location, 'debit', 0, 'credit', v_tax),
    jsonb_build_object('account', '5000', 'location_id', p_location, 'debit', v_cogs, 'credit', 0),
    jsonb_build_object('account', '1200', 'location_id', p_location, 'debit', 0, 'credit', v_cogs)));
  update sales set journal_entry_id = v_j where id = v_sale;
  update inventory_transactions set journal_entry_id = v_j where ref_type = 'sale' and ref_id = v_sale;

  if p_channel <> 'history_batch' then
    select count(*), coalesce(sum(qty), 0) into v_nlines, v_units from sale_lines where sale_id = v_sale;
    perform _emit_event('sale.completed', 'sale', v_sale, p_location, p_customer,
      _actor_name() || ' sold ' || _fmt_qty(v_units) || case when v_units = 1 then ' item' else ' items' end || ' at ' || v_loc.name, p_at);
    perform _emit_inventory_changed(p_location, p_at);
  end if;

  return jsonb_build_object('sale_id', v_sale, 'receipt_no', v_receipt, 'subtotal', v_sub,
    'discount_total', v_ldisc, 'tax_total', v_tax, 'total', v_total, 'change_due', v_change);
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
                      where po.item_id = b.item_id and po.status in ('planned', 'in_progress') having count(*) > 0), _today() + 1)
         else coalesce(
           (select min(x.adj_date) from (
              select y.adj_date, sum(y.rem) over (order by y.adj_date, y.line_id) as cum
                from (select pl.id as line_id, pl.qty_ordered - pl.qty_received - pl.qty_cancelled as rem,
                             greatest(coalesce(pl.expected_on, po.expected_on), _today())
                               + case when b.location_kind = 'shop' and po.ship_to_location_id <> b.location_id then 1 else 0 end as adj_date
                        from po_lines pl join purchase_orders po on po.id = pl.po_id and po.status = 'sent'
                       where pl.item_id = b.item_id and pl.qty_ordered - pl.qty_received - pl.qty_cancelled > 0) y) x
             where x.cum >= greatest(0.001, -b.available + 0.001)),
           _today() + b.lead_time_days + case when b.location_kind = 'shop' then 1 else 0 end)
       end as est_available_date
  from base b;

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
  ), capacity as (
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
  )
  select c.location_id, c.location_code, c.location_name, c.item_id, c.sku, c.name,
         c.category, c.list_price, c.qty, c.qty > 0,
         case when c.qty > 0 then _today()
              else greatest(a.est_available_date, _today() + 1) end
    from capacity c
    left join v_item_availability a on a.item_id = c.item_id and a.location_id = c.location_id
   order by c.location_name, c.category, c.name
$$;

-- A kit's fulfillment method cannot change while it has stock or open commitments.
create function public._guard_kit_fulfillment_change() returns trigger
language plpgsql set search_path = public as $$
begin
  if (old.item_type = 'kit' or new.item_type = 'kit')
     and (old.item_type, old.is_manufactured) is distinct from (new.item_type, new.is_manufactured)
     and (exists (select 1 from inventory_balances where item_id = old.id and qty_on_hand <> 0)
       or exists (select 1 from so_lines sl join sales_orders so on so.id = sl.so_id
                  where sl.item_id = old.id and so.status = 'placed' and sl.qty > sl.qty_fulfilled)
       or exists (select 1 from production_orders where item_id = old.id and status in ('planned', 'in_progress'))) then
    raise exception 'Finish open orders and clear stock before changing how this kit is fulfilled.';
  end if;
  return new;
end $$;
create trigger items_guard_kit_fulfillment_change before update of item_type, is_manufactured on public.items
for each row execute function public._guard_kit_fulfillment_change();
revoke all on function public._guard_kit_fulfillment_change() from public, anon, authenticated;
