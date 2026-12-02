-- Read models use caller privileges and the existing business row policies.
create function public.dashboard_waste_week(p_today date)
returns table (cost numeric, pct numeric, previous_pct numeric)
language sql stable security invoker set search_path = public as $$
  with dates as (select date_trunc('week', p_today::timestamp)::date as monday),
  totals as (
    select coalesce(-sum(t.value_delta) filter (where t.txn_type='waste' and t.business_date >= d.monday),0) as cur,
           sum(t.value_delta) filter (where t.txn_type='prod_receipt' and t.business_date >= d.monday) as produced,
           coalesce(-sum(t.value_delta) filter (where t.txn_type='waste' and t.business_date < d.monday),0) as prev,
           sum(t.value_delta) filter (where t.txn_type='prod_receipt' and t.business_date < d.monday) as prev_produced
      from inventory_transactions t cross join dates d
     where t.txn_type in ('waste','prod_receipt')
       and (t.business_date between d.monday and p_today or t.business_date between d.monday-7 and p_today-7)
  )
  select cur, case when produced>0 then round(100*cur/produced,2) end,
              case when prev_produced>0 then round(100*prev/prev_produced,2) end from totals
$$;

create function public.dashboard_net_sales(p_from date, p_to date)
returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(totals)),'[]'::jsonb) from (
  select d.day as business_date, d.shop as location_id, sum(d.net) as net_sales
    from (
      select s.business_date as day, s.location_id as shop, sum(s.subtotal-s.discount_total) as net
        from sales s where s.business_date between p_from and p_to group by 1,2
      union all
      select r.business_date, r.location_id, -sum(l.refund_amt)
        from returns r join return_lines l on l.return_id=r.id
       where r.business_date between p_from and p_to group by 1,2
    ) d group by 1,2) totals
$$;

create view public.v_purchase_order_list with (security_invoker=true) as
select p.*, s.name as supplier_name, p.po_number || ' ' || s.name as search_text,
       a.ordered, a.received, a.cancelled,
       p.status='sent' and a.received>0 and a.ordered>a.received+a.cancelled as partial,
       case when p.status='sent' and a.ordered>a.received+a.cancelled
            then greatest(0,(select _today())-p.expected_on) else 0 end as days_late
  from purchase_orders p join suppliers s on s.id=p.supplier_id
  cross join lateral (
    select coalesce(sum(l.qty_ordered),0) as ordered, coalesce(sum(l.qty_received),0) as received,
           coalesce(sum(l.qty_cancelled),0) as cancelled from po_lines l where l.po_id=p.id
  ) a;

create view public.v_purchase_order_counts with (security_invoker=true) as
select count(*) as total_count, count(*) filter (where status='draft') as draft,
       count(*) filter (where status='sent') as sent, count(*) filter (where status='received') as received,
       count(*) filter (where status in ('closed','cancelled')) as closed,
       coalesce(sum(total) filter (where status='sent'),0) as sent_value,
       count(*) filter (where status='sent' and expected_on<(select _today()) and days_late>0) as late,
       (select coalesce(sum(balance),0) from v_ap_open_bills) as owed,
       (select count(*) from v_ap_open_bills where due_date<(select _today())) as overdue
  from v_purchase_order_list;

create view public.v_inventory_valuation_difference with (security_invoker=true) as
select (select coalesce(sum(value),0) from v_inventory_valuation)
       - (select coalesce(sum(debit-credit),0) from journal_lines where account_code='1200') as valuation_vs_gl;

revoke all on public.v_purchase_order_list, public.v_purchase_order_counts, public.v_inventory_valuation_difference from public, anon, authenticated;
grant select on public.v_purchase_order_list, public.v_purchase_order_counts, public.v_inventory_valuation_difference to authenticated, service_role;
revoke all on function public.dashboard_waste_week(date), public.dashboard_net_sales(date,date) from public, anon;
grant execute on function public.dashboard_waste_week(date), public.dashboard_net_sales(date,date) to authenticated, service_role;

-- Aggregate receipt dates and line quantities once per eligible order.
create or replace view public.v_supplier_scorecard with (security_invoker = true) as
with st as (select * from app_settings where id = 1),
eligible as materialized (
  select id,supplier_id,sent_on,quoted_lead_days,expected_on from purchase_orders
   where status in ('received','closed') and sent_on >= (select _today())-180
), receipts as (
  select r.po_id,min(r.received_on) as first_rcpt,max(r.received_on) as last_rcpt
    from po_receipts r join eligible e on e.id=r.po_id group by r.po_id
), quantities as (
  select l.po_id,sum(l.qty_ordered) as ordered,sum(l.qty_received) as received
    from po_lines l join eligible e on e.id=l.po_id group by l.po_id
), pos as (
  select e.*,r.first_rcpt,r.last_rcpt,q.ordered,q.received from eligible e
    left join receipts r on r.po_id=e.id left join quantities q on q.po_id=e.id
), agg as (
  select supplier_id, count(*) as po_count,
         (count(*) filter (where last_rcpt is not null and last_rcpt <= expected_on))::numeric / count(*) as on_time_rate,
         avg(first_rcpt - sent_on) filter (where first_rcpt is not null) as avg_actual_lead,
         avg(quoted_lead_days) as avg_quoted_lead,
         sum(received) / nullif(sum(ordered), 0) as fill_rate
    from pos group by 1
), bills as (
  select b.supplier_id,
         coalesce(sum(b.amount - b.amount_paid) filter (where b.status = 'open'), 0) as amount_owed,
         min(b.due_date) filter (where b.status = 'open') as next_due_date,
         coalesce(sum(b.amount - b.amount_paid) filter (where b.status = 'open' and b.due_date < (select _today())), 0) as overdue_amount,
         (count(*) filter (where b.status = 'paid' and (select max(p.paid_on) from ap_payments p where p.bill_id = b.id) <= b.due_date))::numeric
           / nullif(count(*) filter (where b.status = 'paid'), 0) as pct_paid_on_time
    from ap_bills b group by 1
), scored as (
  select s.id as supplier_id, s.code, s.name, s.terms_label, s.quoted_lead_time_days,
         a.po_count, a.on_time_rate, a.avg_actual_lead, a.avg_quoted_lead, a.fill_rate,
         case when a.po_count is null then null
              when coalesce(a.avg_quoted_lead, 0) <= 0 then case when coalesce(a.avg_actual_lead, 0) <= 0 then 1 else 0 end
              else greatest(0, least(1, 1 - greatest(0, a.avg_actual_lead - a.avg_quoted_lead) / a.avg_quoted_lead)) end as lead_score
    from suppliers s left join agg a on a.supplier_id = s.id
   where s.is_active
)
select sc.supplier_id, sc.code, sc.name, sc.terms_label, sc.quoted_lead_time_days,
       coalesce(sc.po_count, 0) as po_count,
       round(sc.on_time_rate, 4) as on_time_rate, round(sc.avg_actual_lead, 2) as avg_actual_lead_days,
       round(sc.avg_quoted_lead, 2) as avg_quoted_lead_days, round(sc.fill_rate, 4) as fill_rate, round(sc.lead_score, 4) as lead_score,
       round(100 * (st.score_w_ontime * sc.on_time_rate + st.score_w_fill * sc.fill_rate + st.score_w_lead * sc.lead_score), 1) as score,
       case when sc.po_count is null then 'unrated'
            when 100 * (st.score_w_ontime * sc.on_time_rate + st.score_w_fill * sc.fill_rate + st.score_w_lead * sc.lead_score) >= st.keep_threshold then 'keep'
            when 100 * (st.score_w_ontime * sc.on_time_rate + st.score_w_fill * sc.fill_rate + st.score_w_lead * sc.lead_score) >= st.watch_threshold then 'watch'
            else 'replace' end as rating,
       coalesce(bl.amount_owed, 0) as amount_owed, bl.next_due_date, coalesce(bl.overdue_amount, 0) as overdue_amount,
       round(bl.pct_paid_on_time, 4) as pct_paid_on_time
  from scored sc cross join st left join bills bl on bl.supplier_id = sc.supplier_id;

-- The headline comparisons read the same journal. Aggregate each signed amount once.
create function public.dashboard_financials(p_today date)
returns table (margin numeric, previous_margin numeric, inventory numeric, previous_inventory numeric)
language sql stable security invoker set search_path = public as $$
  with dates as (
    select date_trunc('month', p_today)::date as first_day,
           (date_trunc('month', p_today)-interval '1 month')::date as previous_start
  ), totals as (
    select coalesce(sum(j.debit-j.credit) filter (where j.account_code='1200'),0) as inventory,
           coalesce(sum(j.debit-j.credit) filter (where j.account_code='1200' and e.entry_date<=p_today-7),0) as old_inventory,
           coalesce(sum(j.credit-j.debit) filter (where j.account_code in ('4000','4100','4200') and e.entry_date between d.first_day and p_today),0) as net,
           coalesce(sum(j.credit-j.debit) filter (where j.account_code in ('4000','4100','4200') and e.entry_date between d.previous_start and least(d.first_day-1,d.previous_start+(p_today-d.first_day))),0) as old_net,
           coalesce(sum(j.debit-j.credit) filter (where j.account_code in ('5000','5050','5060','5100','5150','5200','5300') and e.entry_date between d.first_day and p_today),0) as costs,
           coalesce(sum(j.debit-j.credit) filter (where j.account_code in ('5000','5050','5060','5100','5150','5200','5300') and e.entry_date between d.previous_start and least(d.first_day-1,d.previous_start+(p_today-d.first_day))),0) as old_costs
      from journal_lines j join journal_entries e on e.id=j.entry_id cross join dates d
     where j.account_code='1200' or (e.entry_date between d.previous_start and p_today and
       j.account_code in ('4000','4100','4200','5000','5050','5060','5100','5150','5200','5300'))
  )
  select round(100*(net-costs)/nullif(net,0),1),round(100*(old_net-old_costs)/nullif(old_net,0),1),
         inventory,old_inventory from totals
$$;
revoke all on function public.dashboard_financials(date) from public, anon;
grant execute on function public.dashboard_financials(date) to authenticated, service_role;

-- These comparisons move with the clock even when the shop has no new events.
create function public.dashboard_sales_today(p_today date)
returns table (today date, "todayNet" numeric, "lastWeekSoFar" numeric, "lastWeekFullDay" numeric)
language sql stable security invoker set search_path = public as $$
  select p_today,
         coalesce(sum(subtotal-discount_total) filter (where business_date=p_today),0),
         coalesce(sum(subtotal-discount_total) filter (where business_date=p_today-7 and sold_at<=now()-interval '168 hours'),0),
         coalesce(sum(subtotal-discount_total) filter (where business_date=p_today-7),0)
    from sales where business_date in (p_today,p_today-7)
$$;

create function public.dashboard_orders(p_today date)
returns table (open bigint, "dueSoon" bigint, "newThisWeek" bigint, total bigint, catering bigint)
language sql stable security invoker set search_path = public as $$
  with bounds as (select date_trunc('week',p_today::timestamp) as monday),
  orders as (
    select status, channel, created_at, requested_for,
           requested_for >= (monday at time zone 'America/Denver')
           and requested_for < ((monday+interval '7 days') at time zone 'America/Denver') as this_week
      from sales_orders cross join bounds
     where status='placed' or (status<>'cancelled' and requested_for >= (monday at time zone 'America/Denver')
           and requested_for < ((monday+interval '7 days') at time zone 'America/Denver'))
  )
  select count(*) filter (where status='placed'),
         count(*) filter (where status='placed' and requested_for < ((p_today+8)::timestamp at time zone 'America/Denver')),
         count(*) filter (where status='placed' and created_at>=now()-interval '168 hours'),
         count(*) filter (where this_week),count(*) filter (where this_week and channel='catering') from orders
$$;
revoke all on function public.dashboard_sales_today(date), public.dashboard_orders(date) from public, anon;
grant execute on function public.dashboard_sales_today(date), public.dashboard_orders(date) to authenticated, service_role;
