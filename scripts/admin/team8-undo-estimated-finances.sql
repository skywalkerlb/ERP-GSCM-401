-- Roll back only the generated Team 8 cost estimates and tagged overdue-bill catch-up.
-- Run against the same Team 8 business after applying those transactions.
-- Preview first; change the final ROLLBACK to COMMIT in a reviewed private copy.
begin;
set local role postgres;
set local lock_timeout='10s';
set local statement_timeout='120s';
select set_config('glazed.business_id','00000000-0000-4000-8000-000000000001',true);
create temporary table team8_undo_result(result jsonb) on commit drop;

do $$
declare
 business constant uuid := '00000000-0000-4000-8000-000000000001';
 cost_marker constant text := 'team8-estimated-costs-20260601-20261130-v1';
 ap_marker constant text := 'team8-ap-catchup-20261201-v1';
 cost_journals bigint; payment_rows bigint; sales_before text; sales_after text;
begin
 perform pg_advisory_xact_lock(84012026);
 perform 1 from businesses where id=business and name='Glazed Team 8' for update;
 if not found then raise exception 'Exact Team 8 business not found'; end if;
 create temporary table undo_payments on commit drop as
  select p.id payment_id,p.bill_id,p.amount,p.journal_entry_id
    from ap_payments p join journal_entries j on j.id=p.journal_entry_id
   where p.business_id=business and j.business_id=business and j.source_type='ap_payment' and j.memo like ap_marker||'%';
 create temporary table undo_expenses on commit drop as
  select e.id expense_id,e.journal_entry_id
    from expenses e join journal_entries j on j.id=e.journal_entry_id
   where e.business_id=business and j.business_id=business and j.source_type='team8_estimated_cost'
     and e.memo like cost_marker||'%' and j.memo like cost_marker||'%';
 select md5(coalesce(string_agg(md5(to_jsonb(s)::text),'' order by md5(to_jsonb(s)::text)),'')) into sales_before
   from sales s where s.business_id=business and s.channel='history_batch';
 select count(*) into cost_journals from undo_expenses;
 select count(*) into payment_rows from undo_payments;

 -- Remove only payment events created for these marked AP payments.
 delete from app_events where business_id=business and topic='po.paid' and entity='ap_payment'
   and entity_id in (select payment_id from undo_payments);
 delete from ap_payments where business_id=business and id in (select payment_id from undo_payments);
 update ap_bills b set amount_paid=coalesce((select sum(p.amount) from ap_payments p where p.bill_id=b.id),0),
   status=case when coalesce((select sum(p.amount) from ap_payments p where p.bill_id=b.id),0)>=b.amount then 'paid' else 'open' end
  where b.business_id=business and b.id in (select bill_id from undo_payments);
 delete from expenses where business_id=business and id in (select expense_id from undo_expenses);
 delete from journal_entries where business_id=business and id in (
   select journal_entry_id from undo_payments union select journal_entry_id from undo_expenses
 );

 if exists(select 1 from journal_entries where business_id=business and memo like ap_marker||'%')
    or exists(select 1 from expenses where business_id=business and memo like cost_marker||'%') then
  raise exception 'Tagged Team 8 finance rows remain after rollback';
 end if;
 select md5(coalesce(string_agg(md5(to_jsonb(s)::text),'' order by md5(to_jsonb(s)::text)),'')) into sales_after
   from sales s where s.business_id=business and s.channel='history_batch';
 if sales_before is distinct from sales_after then raise exception 'Team 8 sales history changed'; end if;
 insert into team8_undo_result values(jsonb_build_object('status','rehearsed','estimated_expense_rows',cost_journals,'simulated_ap_payments',payment_rows));
end $$;

select result from team8_undo_result;
rollback;

