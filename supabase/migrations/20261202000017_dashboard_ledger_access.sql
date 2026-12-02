-- Cover the small set of ledger columns used in the two dashboard comparisons.
create index inventory_transactions_dashboard_waste_idx
  on public.inventory_transactions (business_id,business_date) include (txn_type,value_delta)
  where txn_type in ('waste','prod_receipt');
create index journal_lines_inventory_balance_idx
  on public.journal_lines (business_id) include (debit,credit) where account_code='1200';
create index journal_entries_business_date_id_idx
  on public.journal_entries (business_id,entry_date,id);

-- The prior balance is today's all-date balance less subsequent movements.
-- Only the comparison periods and those subsequent movements require a journal date.
create or replace function public.dashboard_financials(p_today date)
returns table (margin numeric, previous_margin numeric, inventory numeric, previous_inventory numeric)
language sql stable security invoker set search_path = public as $$
  with months as (
    select date_trunc('month',p_today)::date as first_day,
           (date_trunc('month',p_today)-interval '1 month')::date as prior_start
  ), bounds as (
    select first_day,prior_start,least(first_day-1,prior_start+(p_today-first_day)) as prior_end from months
  ), totals as (
    select coalesce(sum(j.debit-j.credit) filter (where e.entry_date>p_today-7 and j.account_code='1200'),0) as subsequent,
           coalesce(sum(j.credit-j.debit) filter (where e.entry_date between first_day and p_today and j.account_code in ('4000','4100','4200')),0) as net,
           coalesce(sum(j.credit-j.debit) filter (where e.entry_date between prior_start and prior_end and j.account_code in ('4000','4100','4200')),0) as prior_net,
           coalesce(sum(j.debit-j.credit) filter (where e.entry_date between first_day and p_today and j.account_code in ('5000','5050','5060','5100','5150','5200','5300')),0) as costs,
           coalesce(sum(j.debit-j.credit) filter (where e.entry_date between prior_start and prior_end and j.account_code in ('5000','5050','5060','5100','5150','5200','5300')),0) as prior_costs
      from journal_entries e join journal_lines j on j.entry_id=e.id cross join bounds
     where e.entry_date >= least(first_day,p_today-6) or e.entry_date between prior_start and prior_end
  ), balance as (
    select coalesce(sum(debit-credit),0) as current_balance from journal_lines where account_code='1200'
  )
  select round(100*(net-costs)/nullif(net,0),1),round(100*(prior_net-prior_costs)/nullif(prior_net,0),1),
         current_balance,current_balance-subsequent from totals cross join balance
$$;
