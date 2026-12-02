-- Run with psql against a seeded, migrated test database. Compare under staff RLS.
begin read only;
select business_id as bid, user_id as uid from profiles
 where role='owner' and business_id=(select business_id from inventory_transactions group by 1 order by count(*) desc limit 1)
 limit 1 \gset
set local glazed.business_id=:'bid';
set local request.jwt.claim.sub=:'uid';
select json_build_object('sub',:'uid','role','authenticated')::text as jwt \gset
set local request.jwt.claims=:'jwt';
set local role authenticated;

do $$
declare
  day date;
  monday date;
  month_start date;
  prev_start date;
  old jsonb;
  prior jsonb;
  waste record;
  finance record;
  counts record;
  orders record;
  sales_kpi record;
begin
  foreach day in array array[(select max(business_date) from inventory_transactions), date '1900-01-03'] loop
    monday := date_trunc('week', day)::date;
    month_start := date_trunc('month', day)::date;
    prev_start := (month_start - interval '1 month')::date;
    old := waste_report(monday,day,null)->'summary';
    prior := waste_report(monday-7,day-7,null)->'summary';
    select * into strict waste from dashboard_waste_week(day);
    if (waste.cost,waste.pct,waste.previous_pct) is distinct from
       ((old->>'waste_cost')::numeric,(old->>'waste_pct_of_production_cost')::numeric,(prior->>'waste_pct_of_production_cost')::numeric)
       then raise exception 'Waste comparison failed for %',day; end if;
    select * into strict finance from dashboard_financials(day);
    if (finance.margin,finance.previous_margin,finance.inventory,finance.previous_inventory) is distinct from
       ((select amount from pnl(month_start,day,null) where line_key='gross_margin_pct'),
        (select amount from pnl(prev_start,least(month_start-1,prev_start+(day-month_start)),null) where line_key='gross_margin_pct'),
        gl_balance_on('1200','infinity'),gl_balance_on('1200',day-7))
       then raise exception 'Financial comparison failed for %',day; end if;
    if exists (
      with expected as (
        select l.id as shop,s.period_start as period,s.net_sales as net from locations l
        cross join lateral sales_summary(day-29,day,'day',l.id) s
      ), actual as (
        select location_id as shop,business_date as period,net_sales as net
        from jsonb_to_recordset(dashboard_net_sales(day-29,day)) as t(location_id bigint,business_date date,net_sales numeric)
      )
      select from actual full join expected using (shop,period) where coalesce(actual.net,0)<>coalesce(expected.net,0)
    ) then raise exception 'Sales trend comparison failed for %',day; end if;
    select * into strict orders from dashboard_orders(day);
    if orders.open<>(select count(*) from sales_orders where status='placed') or
       orders.total<>(select count(*) from sales_orders where status<>'cancelled' and (requested_for at time zone 'America/Denver')::date between monday and monday+6)
       then raise exception 'Order comparison failed'; end if;
    select * into strict sales_kpi from dashboard_sales_today(day);
    if sales_kpi."todayNet"<>(select coalesce(sum(subtotal-discount_total),0) from sales where business_date=day)
       then raise exception 'Daily sales comparison failed'; end if;
  end loop;
  if (select valuation_vs_gl from v_inventory_valuation_difference) is distinct from
     (select valuation_vs_gl from v_inventory_gl_check) then raise exception 'Inventory difference changed'; end if;
  select * into strict counts from v_purchase_order_counts;
  if counts.total_count<>(select count(*) from purchase_orders) or counts.total_count<>counts.draft+counts.sent+counts.received+counts.closed
     or counts.owed<>(select coalesce(sum(balance),0) from v_ap_open_bills)
     or exists(select from v_purchase_order_list p where p.received<>(select coalesce(sum(l.qty_received),0) from po_lines l where l.po_id=p.id))
     then raise exception 'Purchasing comparison failed'; end if;
  if has_function_privilege('anon','dashboard_waste_week(date)','EXECUTE') or has_table_privilege('anon','v_purchase_order_list','SELECT')
     then raise exception 'Anonymous read grant'; end if;
end $$;
rollback;
