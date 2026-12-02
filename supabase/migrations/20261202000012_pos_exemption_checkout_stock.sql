-- Record a per-ticket exemption. A zero-rate location does not imply exemption.
alter table public.sales add column tax_exemption_reason text
  check (tax_exemption_reason is null or (
    channel = 'pos' and tax_rate = 0 and tax_total = 0
    and tax_exemption_reason ~ '[^[:space:]]' and char_length(tax_exemption_reason) <= 250
  ));

-- The same one-level expansion is used for promises, checkout and availability.
-- Only finished items have a separate day-old selling condition.
create view public._sale_stock_components with (security_invoker = true) as
select i.id as item_id, i.id as stock_item_id, 'fresh'::stock_condition as condition, 1::numeric as qty_per
from items i where i.item_type <> 'kit' or i.is_manufactured
union all
select i.id, i.id, 'day_old'::stock_condition, 1::numeric
from items i where i.item_type = 'finished'
union all
select i.id, b.component_item_id, 'fresh'::stock_condition, b.qty_per
from items i join bom_lines b on b.parent_item_id = i.id
where i.item_type = 'kit' and not i.is_manufactured;

create view public._pickup_stock_allocations with (security_invoker = true) as
select so.location_id, c.stock_item_id as item_id,
       sum(round((sl.qty - sl.qty_fulfilled) * c.qty_per, 3)) as qty
from sales_orders so join so_lines sl on sl.so_id = so.id
join _sale_stock_components c on c.item_id = sl.item_id and c.condition = 'fresh'
where so.status = 'placed' and sl.qty > sl.qty_fulfilled
group by 1, 2;

revoke all on public._sale_stock_components, public._pickup_stock_allocations from public, anon, authenticated, service_role;
-- Inventory is an invoker view. These reads still use the underlying tenant RLS.
grant select on public._sale_stock_components, public._pickup_stock_allocations to authenticated, service_role, glazed_executor;

-- One shop snapshot for register and fulfillment previews, with no costs or
-- customer/order details. JSON keeps the full result beyond the REST row cap.
create function public.get_checkout_stock(p_location_id bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _require_role('{cashier}');
  if not exists (select 1 from locations where id = p_location_id and kind = 'shop' and is_active) then
    raise exception 'Choose an active shop.';
  end if;

  return (
    with allocated as materialized (
      select item_id, qty from _pickup_stock_allocations where location_id = p_location_id
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'item_id', c.item_id, 'stock_item_id', c.stock_item_id, 'condition', c.condition,
      'qty_per', c.qty_per, 'on_hand', coalesce(b.qty_on_hand, 0),
      'unreserved', greatest(0, coalesce(b.qty_on_hand, 0) - coalesce(a.qty, 0))
    )), '[]'::jsonb)
    from _sale_stock_components c
    join items i on i.id = c.item_id and i.is_active and i.is_sellable
    left join inventory_balances b on b.location_id = p_location_id and b.item_id = c.stock_item_id and b.condition = c.condition
    left join allocated a on a.item_id = c.stock_item_id and c.condition = 'fresh'
    -- Manufactured kits also require a recipe to be sold.
    where i.item_type <> 'kit' or exists (select 1 from bom_lines where parent_item_id = i.id)
  );
end $$;

create or replace function _create_so(
  p_customer bigint, p_location bigint, p_requested_for timestamptz, p_lines jsonb,
  p_channel text, p_notes text, p_at timestamptz
) returns bigint
language plpgsql
set search_path = public
as $$
declare
  v_so   bigint;
  v_no   text;
  v_loc  locations%rowtype;
  v_cust customers%rowtype;
  v_total numeric;
begin
  select * into v_loc from locations where id = p_location and is_active;
  if not found or v_loc.kind <> 'shop' then raise exception 'Choose a shop for this order.'; end if;
  select * into v_cust from customers where id = p_customer;
  if not found then raise exception 'Choose a customer.'; end if;
  if p_requested_for is null then raise exception 'Choose a pickup or delivery time.'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add at least one item to the order.'; end if;
  if exists (select 1 from jsonb_array_elements(p_lines) e
              where coalesce((e->>'qty')::numeric, 0) <= 0) then
    raise exception 'Quantity must be more than 0.'; end if;
  if exists (select 1 from jsonb_array_elements(p_lines) e
              left join items i on i.id = (e->>'item_id')::bigint
              where i.id is null or not i.is_sellable or not i.is_active) then
    raise exception 'One of the items cannot be ordered.'; end if;

  -- Serialize new promises with POS using the same sorted stock item locks.
  perform _lock_items(array(
    select distinct c.stock_item_id
    from jsonb_array_elements(p_lines) e
    join _sale_stock_components c on c.item_id = (e->>'item_id')::bigint and c.condition = 'fresh'
  ));

  v_no := _next_doc_no('ORD');
  insert into sales_orders (so_number, customer_id, location_id, channel, requested_for, notes, created_at, created_by)
  values (v_no, p_customer, p_location, p_channel, p_requested_for, p_notes, _now(p_at), auth.uid())
  returning id into v_so;

  -- merge duplicate items, price on the server
  insert into so_lines (so_id, item_id, qty, unit_price)
  select v_so, i.id, q.qty, i.list_price
    from (select (e->>'item_id')::bigint as item_id, sum((e->>'qty')::numeric) as qty
            from jsonb_array_elements(p_lines) e group by 1) q
    join items i on i.id = q.item_id
   order by i.id;

  select sum(round(qty * unit_price, 2)) into v_total from so_lines where so_id = v_so;
  perform _emit_event('so.placed', 'sales_order', v_so, p_location, p_customer,
    'Order ' || v_no || ' placed for ' || v_cust.name || ' at ' || v_loc.name
      || ' ($' || to_char(v_total, 'FM999,990.00') || ')', p_at);
  perform _emit_inventory_changed(p_location, p_at);
  return v_so;
end $$;

create function _post_checkout_sale(
  p_location bigint, p_lines jsonb, p_order_discount jsonb, p_payment jsonb, p_customer bigint,
  p_channel text, p_at timestamptz, p_so_id bigint default null, p_ticket_count int default 1,
  p_price_override boolean default false,
  p_tax_exemption_reason text default null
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
  v_tax_rate numeric;
  v_reason  text;
  v_short   text;
  v_total   numeric;
  v_method  text := coalesce(p_payment->>'method', 'card');
  v_tender  numeric;
  v_change  numeric := 0;
  v_cogs    numeric := 0;
  v_line_cogs numeric;
  v_j       bigint;
  r         record;
  component record;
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
  v_tax_rate := v_loc.tax_rate;
  if p_tax_exemption_reason is not null then
    v_reason := regexp_replace(p_tax_exemption_reason, '^[[:space:]]+|[[:space:]]+$', '', 'g');
    if p_channel <> 'pos' or v_reason = '' or char_length(v_reason) > 250 then
      raise exception 'Enter a sales tax exemption reason or reference of 1 to 250 characters.';
    end if;
    v_tax_rate := 0;
  end if;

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

  -- Lock every item involved before reading physical and reserved quantities.
  select array_agg(distinct c.stock_item_id) into v_ids
    from jsonb_array_elements(p_lines) e
    join _sale_stock_components c on c.item_id = (e->>'item_id')::bigint
      and c.condition = coalesce(e->>'condition', 'fresh')::stock_condition;
  perform _lock_items(v_ids);

  -- document header
  v_receipt := _next_doc_no('RCPT');
  insert into sales (receipt_no, location_id, business_date, sold_at, cashier_id, customer_id, channel, ticket_count,
                     tax_rate, tax_exemption_reason, payment_method, sales_order_id, created_by)
  values (v_receipt, p_location, _bdate(v_at), v_at, auth.uid(), p_customer, p_channel, greatest(coalesce(p_ticket_count, 1), 1),
          v_tax_rate, v_reason, v_method, p_so_id, auth.uid())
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

  -- Aggregate demand by physical stock item and condition, including shared BOMs.
  select coalesce(jsonb_agg(jsonb_build_object('item_id', c.stock_item_id, 'condition', c.condition,
                                               'qty', round(sl.qty * c.qty_per, 3))), '[]')
    into v_need
    from sale_lines sl join _sale_stock_components c on c.item_id = sl.item_id and c.condition = sl.condition
   where sl.sale_id = v_sale and round(sl.qty * c.qty_per, 3) > 0;
  perform _check_stock(p_location, v_need);

  if p_channel = 'pos' then
    with need as (
      select (e->>'item_id')::bigint as item_id, sum((e->>'qty')::numeric) as qty
      from jsonb_array_elements(v_need) e where e->>'condition' = 'fresh' group by 1
    )
    select string_agg(
      'Only ' || _fmt_qty(greatest(0, coalesce(b.qty_on_hand, 0) - a.qty)) || ' ' || i.name
        || ' available for POS at ' || v_loc.name || ' after pickup reservations', '. ' order by i.name
    ) into v_short
    from need n join _pickup_stock_allocations a on a.item_id = n.item_id and a.location_id = p_location
    join items i on i.id = n.item_id
    left join inventory_balances b on b.item_id = n.item_id and b.location_id = p_location and b.condition = 'fresh'
    where coalesce(b.qty_on_hand, 0) - a.qty < n.qty;
    if v_short is not null then
      raise exception '%', v_short using hint = 'Reduce the quantity or choose another shop.';
    end if;
  end if;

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
  v_tax   := round(v_net * v_tax_rate, 2);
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
      for component in select b.component_item_id, round(r.qty * b.qty_per, 3) as q
                 from bom_lines b where b.parent_item_id = r.item_id order by b.component_item_id loop
        continue when component.q = 0;
        select v_line_cogs + abs(x.value_delta) into v_line_cogs
          from _post_inventory(component.component_item_id, p_location, 'fresh', -component.q, 'sale', null, 'sale', v_sale, r.id, null, v_at) x;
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

-- Keep the private signature used by order fulfillment and returns.
create or replace function public._post_sale(
  p_location bigint, p_lines jsonb, p_order_discount jsonb, p_payment jsonb, p_customer bigint,
  p_channel text, p_at timestamptz, p_so_id bigint default null, p_ticket_count int default 1,
  p_price_override boolean default false
) returns jsonb language sql set search_path = public as $$
  select _post_checkout_sale(p_location, p_lines, p_order_discount, p_payment, p_customer,
                             p_channel, p_at, p_so_id, p_ticket_count, p_price_override);
$$;

-- Replace the REST signature so default and reason-bearing requests are unambiguous.
drop function public.complete_sale(bigint,jsonb,jsonb,jsonb,bigint,text,int,timestamptz);
create or replace function public.complete_sale(
  p_location_id bigint,
  p_lines jsonb,
  p_order_discount jsonb default null,
  p_payment jsonb default '{"method":"card"}',
  p_customer_id bigint default null,
  p_channel text default 'pos',
  p_ticket_count int default 1,
  p_at timestamptz default null,
  p_tax_exemption_reason text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_channel text := case when p_channel = 'history_batch' and _is_system() then 'history_batch' else 'pos' end;
begin
  perform _require_role('{cashier}');
  return _post_checkout_sale(p_location_id, p_lines, _pos_code_discount(p_order_discount,p_lines), coalesce(p_payment, '{"method":"card"}'),
                    p_customer_id, v_channel, p_at, null, case when v_channel = 'history_batch' then p_ticket_count else 1 end, false, p_tax_exemption_reason);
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
), reserved as materialized (
  select location_id, item_id, qty from _pickup_stock_allocations
), kit_stock as (
  select c.item_id, l.id as location_id,
         floor(min(coalesce(b.fresh, 0) / c.qty_per)) as fresh,
         floor(min(greatest(0, coalesce(b.fresh, 0) - coalesce(r.qty, 0)) / c.qty_per)) as available,
         ceil(max(greatest(0, coalesce(r.qty, 0) - coalesce(b.fresh, 0)) / c.qty_per)) as shortage
    from _sale_stock_components c
    join items i on i.id = c.item_id and i.item_type = 'kit' and not i.is_manufactured
    cross join locs l
    left join bal b on b.item_id = c.stock_item_id and b.location_id = l.id
    left join reserved r on r.item_id = c.stock_item_id and r.location_id = l.id
   where c.condition = 'fresh'
   group by 1, 2
), kit_orders as (
  select sl.item_id, so.location_id, sum(sl.qty - sl.qty_fulfilled) as qty
    from sales_orders so join so_lines sl on sl.so_id = so.id
   where so.status = 'placed' and sl.qty > sl.qty_fulfilled group by 1, 2
), onord as (
  select pl.item_id, po.ship_to_location_id as location_id,
         sum(pl.qty_ordered - pl.qty_received - pl.qty_cancelled) as qty
    from po_lines pl join purchase_orders po on po.id = pl.po_id and po.status = 'sent'
   where pl.qty_ordered - pl.qty_received - pl.qty_cancelled > 0 group by 1, 2
), base as (
  select i.id as item_id, i.sku, i.name, i.category, i.item_type, i.uom, i.reorder_point,
         i.is_manufactured, i.is_purchasable, i.lead_time_days,
         l.id as location_id, l.code as location_code, l.name as location_name, l.kind as location_kind,
         coalesce(k.fresh, b.total, 0) as on_hand,
         coalesce(k.fresh, b.fresh, 0) as on_hand_fresh, coalesce(b.day_old, 0) as on_hand_day_old,
         coalesce(r.qty, ko.qty, 0) as allocated,
         coalesce(k.available, greatest(0, coalesce(b.fresh, 0) - coalesce(r.qty, 0)) + coalesce(b.day_old, 0)) as available,
         case when i.item_type = 'kit' and not i.is_manufactured
              then least(coalesce(ko.qty, 0), coalesce(k.shortage, ko.qty, 0))
              else greatest(0, coalesce(r.qty, 0) - coalesce(b.fresh, 0)) end as backordered,
         coalesce(oo.qty, 0) as on_order
    from items i
    cross join locs l
    left join bal b on b.item_id = i.id and b.location_id = l.id and (i.item_type <> 'kit' or i.is_manufactured)
    left join kit_stock k on k.item_id = i.id and k.location_id = l.id
    left join reserved r on r.item_id = i.id and r.location_id = l.id
    left join kit_orders ko on ko.item_id = i.id and ko.location_id = l.id and i.item_type = 'kit' and not i.is_manufactured
    left join onord oo on oo.item_id = i.id and oo.location_id = l.id
   where i.is_active
)
select b.item_id, b.sku, b.name, b.category, b.item_type, b.uom, b.location_id, b.location_code, b.location_name, b.location_kind,
       b.on_hand, b.on_hand_fresh, b.on_hand_day_old, b.allocated, b.available, b.backordered, b.on_order,
       b.reorder_point,
       case
         when b.available > 0 and b.backordered = 0 then _today()
         when b.item_type = 'kit' and not b.is_manufactured then _today() + coalesce((select max(c.lead_time_days) from bom_lines bm join items c on c.id = bm.component_item_id
                                                             where bm.parent_item_id = b.item_id), 1)
         when b.is_manufactured then
           coalesce((select greatest(min(po.due_date), _today()) from production_orders po
                      where po.item_id = b.item_id and (not _shop_production() or po.location_id = b.location_id) and po.status in ('planned', 'in_progress') having count(*) > 0), _today() + 1)
         else coalesce(
           (select min(x.adj_date) from (
              select y.adj_date, sum(y.rem) over (order by y.adj_date, y.line_id) as cum
                from (select pl.id as line_id, pl.qty_ordered - pl.qty_received - pl.qty_cancelled as rem,
                             greatest(coalesce(pl.expected_on, po.expected_on), _today())
                               + case when b.location_kind = 'shop' and po.ship_to_location_id <> b.location_id then 1 else 0 end as adj_date
                        from po_lines pl join purchase_orders po on po.id = pl.po_id and po.status = 'sent'
                       where pl.item_id = b.item_id and pl.qty_ordered - pl.qty_received - pl.qty_cancelled > 0) y) x
             where x.cum >= b.backordered + 0.001),
           _today() + b.lead_time_days + case when b.location_kind = 'shop' and not _shop_production() then 1 else 0 end)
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
  ), allocated_stock as materialized (
    select item_id, location_id, qty from _pickup_stock_allocations
  ), capacity as materialized (
    select l.id as location_id, l.code as location_code, l.name as location_name,
           i.id as item_id, i.sku, i.name, i.category, i.list_price,
           case when i.item_type = 'kit' and not exists (
             select 1 from bom_lines where parent_item_id = i.id
           ) then 0 when i.item_type = 'kit' and not i.is_manufactured then coalesce((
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

grant create on schema public to glazed_executor;
alter function public.get_checkout_stock(bigint) owner to glazed_executor;
alter function public._post_checkout_sale(bigint,jsonb,jsonb,jsonb,bigint,text,timestamptz,bigint,int,boolean,text) owner to glazed_executor;
alter function public.complete_sale(bigint,jsonb,jsonb,jsonb,bigint,text,int,timestamptz,text) owner to glazed_executor;
revoke create on schema public from glazed_executor;

revoke all on function public._post_checkout_sale(bigint,jsonb,jsonb,jsonb,bigint,text,timestamptz,bigint,int,boolean,text)
  from public, anon, authenticated, service_role;
revoke all on function public.get_checkout_stock(bigint),
  public.complete_sale(bigint,jsonb,jsonb,jsonb,bigint,text,int,timestamptz,text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_checkout_stock(bigint),
  public.complete_sale(bigint,jsonb,jsonb,jsonb,bigint,text,int,timestamptz,text) to authenticated, service_role;

notify pgrst, 'reload schema';
