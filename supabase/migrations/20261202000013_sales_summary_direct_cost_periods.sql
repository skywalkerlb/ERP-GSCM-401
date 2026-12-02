-- Include periods with direct production costs even when no sales or returns were posted.
create or replace function public.sales_summary(p_from date, p_to date, p_grain text default 'day', p_location bigint default null)
returns table (
  period_start date, period_label text, tickets bigint, units numeric, gross_sales numeric, discounts numeric,
  returns numeric, net_sales numeric, tax numeric, cogs numeric, gross_profit numeric, avg_ticket numeric
)
language sql stable
set search_path = public
as $$
  with g as (select case when p_grain = 'week' then 'week' else 'day' end as grain),
  s as (
    select date_trunc(g.grain, sa.business_date)::date as ps,
           sum(sa.ticket_count) as tickets, sum(sa.subtotal) as gross, sum(sa.discount_total) as disc, sum(sa.tax_total) as tax,
           sum(l.units) as units, sum(l.cogs) as cogs
      from sales sa cross join g
      join lateral (select sum(sl.qty) as units, sum(sl.cogs_total) as cogs from sale_lines sl where sl.sale_id = sa.id) l on true
     where sa.business_date between p_from and p_to and (p_location is null or sa.location_id = p_location)
     group by 1
  ), r as (
    select date_trunc(g.grain, rt.business_date)::date as ps,
           sum(rl.gross_amt) as ret_gross, sum(rl.gross_amt - rl.refund_amt) as disc_rev, sum(rl.cost_amt) as ret_cost
      from returns rt cross join g
      join return_lines rl on rl.return_id = rt.id
     where rt.business_date between p_from and p_to and (p_location is null or rt.location_id = p_location)
     group by 1
  ), d as (
    select date_trunc(g.grain, je.entry_date)::date as ps, sum(jl.debit-jl.credit) as direct_costs
      from journal_entries je cross join g join journal_lines jl on jl.entry_id=je.id
     where je.entry_date between p_from and p_to and jl.account_code in ('5050','5060')
       and (p_location is null or jl.location_id=p_location)
     group by 1
  ), v as (
    select coalesce(s.ps,r.ps,d.ps) as ps, s.tickets, s.units, s.gross, s.disc, s.tax, s.cogs,
           r.ret_gross, r.disc_rev, r.ret_cost, coalesce(d.direct_costs,0) as direct_costs
      from s full join r on r.ps=s.ps
      full join d on d.ps=coalesce(s.ps,r.ps)
  )
  select v.ps, to_char(v.ps, 'Mon FMDD'),
         coalesce(v.tickets,0), coalesce(v.units,0), coalesce(v.gross,0),
         coalesce(v.disc,0)-coalesce(v.disc_rev,0), coalesce(v.ret_gross,0),
         coalesce(v.gross,0)-(coalesce(v.disc,0)-coalesce(v.disc_rev,0))-coalesce(v.ret_gross,0),
         coalesce(v.tax,0), coalesce(v.cogs,0)-coalesce(v.ret_cost,0)+v.direct_costs,
         coalesce(v.gross,0)-(coalesce(v.disc,0)-coalesce(v.disc_rev,0))-coalesce(v.ret_gross,0)
           -(coalesce(v.cogs,0)-coalesce(v.ret_cost,0)+v.direct_costs),
         case when coalesce(v.tickets,0)>0 then round((coalesce(v.gross,0)-coalesce(v.disc,0))/v.tickets,2) end
    from v order by 1
$$;
