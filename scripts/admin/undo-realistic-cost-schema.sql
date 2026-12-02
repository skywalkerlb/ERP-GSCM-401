-- Restore the previous report functions and remove the added finance accounts
-- from migration 20261202000010_realistic_cost_accounts. First run the Team 8
-- finance data rollback. Any posting to an added account aborts this script.
-- Preview first; change the final ROLLBACK to COMMIT in a reviewed private copy.
begin;
set local role postgres;
set local lock_timeout='10s';
set local statement_timeout='120s';
create temporary table finance_schema_undo_result(result jsonb) on commit drop;

do $$
begin
 if exists(select 1 from public.journal_lines where account_code in ('5050','5060','6110','6120','6300','6400','6500')) then
  raise exception 'Added finance accounts have postings; undo tagged Team 8 estimates and review other postings first';
 end if;
 if exists(select 1 from public.expenses where account_code in ('5050','5060','6110','6120','6300','6400','6500')) then
  raise exception 'Added finance accounts still have expense rows; undo tagged Team 8 estimates and review other expenses first';
 end if;
end $$;

-- Restore the P&L definition from migration 20261109000013_reports.sql.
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
           coalesce((select d - c from a where code = '5100'), 0) as waste,
           coalesce((select d - c from a where code = '5150'), 0) as qual,
           coalesce((select d - c from a where code = '5200'), 0) as scrap,
           coalesce((select d - c from a where code = '5300'), 0) as adj,
           coalesce((select sum(d - c) from a where code like '6%'), 0) as opex
  ), t as (
    select v.*, v.sales - v.ret - v.disc as net,
           v.cogs + v.waste + v.qual + v.scrap + v.adj as costs,
           v.sales - v.ret - v.disc - (v.cogs + v.waste + v.qual + v.scrap + v.adj) as gp
      from v
  )
  select 10, 'gross_sales', 'Gross sales', '4000', t.sales, 'line' from t
  union all select 20, 'returns', 'Less: returns', '4100', t.ret, 'line' from t
  union all select 30, 'discounts', 'Less: discounts', '4200', t.disc, 'line' from t
  union all select 40, 'net_sales', 'Net sales', null, t.net, 'subtotal' from t
  union all select 50, 'cogs', 'Cost of goods sold', '5000', t.cogs, 'line' from t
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

-- Restore sales_summary without direct labor or packaging additions.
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
  )
  select coalesce(s.ps, r.ps), to_char(coalesce(s.ps, r.ps), 'Mon FMDD'),
         coalesce(s.tickets, 0), coalesce(s.units, 0), coalesce(s.gross, 0),
         coalesce(s.disc, 0) - coalesce(r.disc_rev, 0), coalesce(r.ret_gross, 0),
         coalesce(s.gross, 0) - (coalesce(s.disc, 0) - coalesce(r.disc_rev, 0)) - coalesce(r.ret_gross, 0),
         coalesce(s.tax, 0), coalesce(s.cogs, 0) - coalesce(r.ret_cost, 0),
         coalesce(s.gross, 0) - (coalesce(s.disc, 0) - coalesce(r.disc_rev, 0)) - coalesce(r.ret_gross, 0)
           - (coalesce(s.cogs, 0) - coalesce(r.ret_cost, 0)),
         case when coalesce(s.tickets, 0) > 0
              then round((coalesce(s.gross, 0) - coalesce(s.disc, 0)) / s.tickets, 2) end
    from s full join r on r.ps = s.ps
   order by 1
$$;

delete from public.gl_accounts a using (values
 ('5050','Direct production labor'),('5060','Packaging'),('6110','Rent'),
 ('6120','Utilities'),('6300','Insurance'),('6400','Card processing fees'),('6500','Shop supplies')
) x(code,name) where a.code=x.code and a.name=x.name;
delete from public.business_account_defaults a using (values
 ('5050','Direct production labor'),('5060','Packaging'),('6110','Rent'),
 ('6120','Utilities'),('6300','Insurance'),('6400','Card processing fees'),('6500','Shop supplies')
) x(code,name) where a.code=x.code and a.name=x.name;

insert into finance_schema_undo_result values(jsonb_build_object('status','rehearsed','restored_functions',2,'removed_unposted_accounts',true));
select result from finance_schema_undo_result;
rollback;
