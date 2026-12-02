-- 0042: Separate direct production costs and common operating expenses.
-- Defaults are copied to every new business; existing tenant charts are extended.
insert into public.business_account_defaults(code,name,type,statement,normal_side)
select x.code,x.name,'expense','income','debit'
  from (values
    ('5050','Direct production labor'),
    ('5060','Packaging'),
    ('6110','Rent'),
    ('6120','Utilities'),
    ('6300','Insurance'),
    ('6400','Card processing fees'),
    ('6500','Shop supplies')
  ) x(code,name)
 where not exists(select 1 from public.business_account_defaults d where d.code=x.code);

insert into public.gl_accounts(business_id,code,name,type,statement,normal_side)
select b.id,x.code,x.name,x.type,x.statement,x.normal_side
  from public.businesses b
 cross join (values
   ('5050','Direct production labor','expense','income','debit'),
   ('5060','Packaging','expense','income','debit'),
   ('6110','Rent','expense','income','debit'),
   ('6120','Utilities','expense','income','debit'),
   ('6300','Insurance','expense','income','debit'),
   ('6400','Card processing fees','expense','income','debit'),
   ('6500','Shop supplies','expense','income','debit')
  ) x(code,name,type,statement,normal_side)
on conflict(business_id,code) do nothing;

-- Direct labor and packaging belong in cost of sales so gross margin reflects
-- making and packing products. The remaining payroll and overhead stay in OPEX.
create or replace function public.pnl(p_from date, p_to date, p_location bigint default null)
returns table (sort_order int, line_key text, label text, account_code text, amount numeric, line_type text)
language sql stable
set search_path = public
as $$
  with a as (
    select jl.account_code as code, coalesce(sum(jl.debit), 0) as d, coalesce(sum(jl.credit), 0) as c
      from journal_lines jl join journal_entries je on je.id = jl.entry_id
     where je.entry_date between p_from and p_to and (p_location is null or jl.location_id = p_location)
     group by 1
  ), v as (
    select coalesce((select c - d from a where code = '4000'), 0) as sales,
           coalesce((select d - c from a where code = '4100'), 0) as ret,
           coalesce((select d - c from a where code = '4200'), 0) as disc,
           coalesce((select d - c from a where code = '5000'), 0) as cogs,
           coalesce((select d - c from a where code = '5050'), 0) as labor,
           coalesce((select d - c from a where code = '5060'), 0) as packaging,
           coalesce((select d - c from a where code = '5100'), 0) as waste,
           coalesce((select d - c from a where code = '5150'), 0) as qual,
           coalesce((select d - c from a where code = '5200'), 0) as scrap,
           coalesce((select d - c from a where code = '5300'), 0) as adj,
           coalesce((select sum(d - c) from a where code like '6%'), 0) as opex
  ), t as (
    select v.*, v.sales - v.ret - v.disc as net,
           v.cogs + v.labor + v.packaging + v.waste + v.qual + v.scrap + v.adj as costs,
           v.sales - v.ret - v.disc - (v.cogs + v.labor + v.packaging + v.waste + v.qual + v.scrap + v.adj) as gp
      from v
  )
  select 10, 'gross_sales', 'Gross sales', '4000', t.sales, 'line' from t
  union all select 20, 'returns', 'Less: returns', '4100', t.ret, 'line' from t
  union all select 30, 'discounts', 'Less: discounts', '4200', t.disc, 'line' from t
  union all select 40, 'net_sales', 'Net sales', null, t.net, 'subtotal' from t
  union all select 50, 'cogs', 'Cost of goods sold', '5000', t.cogs, 'line' from t
  union all select 55, 'production_labor', 'Direct production labor', '5050', t.labor, 'line' from t
  union all select 56, 'packaging', 'Packaging', '5060', t.packaging, 'line' from t
  union all select 60, 'waste', 'Waste and spoilage', '5100', t.waste, 'line' from t
  union all select 70, 'quality_returns', 'Quality returns', '5150', t.qual, 'line' from t
  union all select 80, 'scrap', 'Production scrap', '5200', t.scrap, 'line' from t
  union all select 90, 'adjustments', 'Inventory adjustments', '5300', t.adj, 'line' from t
  union all select 100, 'total_costs', 'Total cost of sales and losses', null, t.costs, 'subtotal' from t
  union all select 110, 'gross_profit', 'Gross profit', null, t.gp, 'total' from t
  union all select 120, 'gross_margin_pct', 'Gross margin %', null,
         case when t.net <> 0 then round(100 * t.gp / t.net, 1) end, 'pct' from t
  union all select 200 + row_number() over (order by g.code)::int, 'opex_' || g.code, g.name, g.code,
         coalesce((select a.d - a.c from a where a.code = g.code), 0), 'line'
    from gl_accounts g where g.code like '6%'
  union all select 300, 'total_opex', 'Total operating expenses', null, t.opex, 'subtotal' from t
  union all select 310, 'operating_income', 'Operating income', null, t.gp - t.opex, 'total' from t
  order by 1
$$;

-- Keep the Sales report gross profit consistent with the direct costs used by
-- the P&L. `cogs` in this report is total product cost (inventory COGS plus
-- direct production labor and packaging); Finance shows each direct cost apart.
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
    select coalesce(s.ps,r.ps) as ps, s.tickets, s.units, s.gross, s.disc, s.tax, s.cogs,
           r.ret_gross, r.disc_rev, r.ret_cost, coalesce(d.direct_costs,0) as direct_costs
      from s full join r on r.ps=s.ps
      left join d on d.ps=coalesce(s.ps,r.ps)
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

