-- Catch up overdue supplier bills for the imported Team 8 simulation.
-- Bills still within their 30-day terms remain open; only overdue balances are paid.
-- Preview first and leave ROLLBACK in place. Apply via a reviewed private copy
-- with the final ROLLBACK changed to COMMIT after backup and rehearsal.
begin;
set local role postgres;
set local lock_timeout='10s';
set local statement_timeout='120s';
select set_config('glazed.business_id','00000000-0000-4000-8000-000000000001',true);
create temporary table team8_ap_result(result jsonb) on commit drop;

do $$
declare
 business constant uuid := '00000000-0000-4000-8000-000000000001';
 import_run constant text := 'team8-20260601-20261130-v1-simulated';
 marker constant text := 'team8-ap-catchup-20261201-v1';
 as_of date := public._today();
 overdue_bill record; payment_id bigint; paid_on date; inherited boolean; needs_auth boolean;
 foreign_before text; foreign_after text; bill_count_before bigint; bill_count_after bigint;
 bill_total_before numeric; bill_total_after numeric; cash_balance numeric;
begin
 perform pg_advisory_xact_lock(84012026);
 perform 1 from businesses where id=business and name='Glazed Team 8' for update;
 if not found then raise exception 'Exact Team 8 business not found'; end if;
 if (select count(*) from suppliers where business_id=business and notes=import_run and code in ('T8-ING','T8-BEV'))<>2 then
  raise exception 'Expected the two simulated Team 8 suppliers';
 end if;
 if exists(select 1 from journal_entries where business_id=business and source_type='ap_payment' and memo like marker||'%') then
  insert into team8_ap_result values(jsonb_build_object('status','already applied','run',marker)); return;
 end if;

 select md5(
   (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'') from journal_entries x where business_id<>business)||
   (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'') from journal_lines x where business_id<>business)||
   (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'') from ap_bills x where business_id<>business)||
   (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'') from ap_payments x where business_id<>business)
 ) into foreign_before;
 select count(*),coalesce(sum(b.amount),0) into bill_count_before,bill_total_before
   from ap_bills b join suppliers s on s.id=b.supplier_id
  where b.business_id=business and s.notes=import_run and s.code in ('T8-ING','T8-BEV');

 select pg_has_role('glazed_executor','anon','MEMBER'),not has_schema_privilege('glazed_executor','auth','USAGE') into inherited,needs_auth;
 if needs_auth then
  if inherited or exists(select 1 from pg_policies where schemaname='public' and 'anon'=any(roles)) then raise exception 'Review executor permissions before proceeding'; end if;
  grant anon to glazed_executor;
  if not has_schema_privilege('glazed_executor','auth','USAGE') then raise exception 'Temporary Auth access unavailable'; end if;
 end if;

 for overdue_bill in
  select bill.id,bill.amount-bill.amount_paid as balance,bill.due_date
    from ap_bills bill join suppliers s on s.id=bill.supplier_id
   where bill.business_id=business and s.notes=import_run and s.code in ('T8-ING','T8-BEV')
     and bill.status='open' and bill.amount>bill.amount_paid and bill.due_date<as_of
   order by bill.due_date,bill.id
 loop
  paid_on:=least(overdue_bill.due_date+5,as_of);
  payment_id:=record_ap_payment(overdue_bill.id,overdue_bill.balance,paid_on,'ach',(paid_on+time '14:15') at time zone 'America/Denver');
  update journal_entries set memo=marker||' | simulated ACH catch-up for bill '||overdue_bill.id
   where business_id=business and source_type='ap_payment' and source_id=payment_id;
 end loop;

 if exists(select 1 from ap_bills bill join suppliers s on s.id=bill.supplier_id
   where bill.business_id=business and s.notes=import_run and s.code in ('T8-ING','T8-BEV')
     and bill.status='open' and bill.amount>bill.amount_paid and bill.due_date<as_of) then
  raise exception 'An overdue Team 8 supplier bill remains';
 end if;
 select coalesce(sum(debit-credit),0) into cash_balance from journal_lines where business_id=business and account_code='1000';
 if cash_balance<0 then raise exception 'Team 8 cash would become negative'; end if;

 select md5(
   (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'') from journal_entries x where business_id<>business)||
   (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'') from journal_lines x where business_id<>business)||
   (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'') from ap_bills x where business_id<>business)||
   (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'') from ap_payments x where business_id<>business)
 ) into foreign_after;
 if foreign_before is distinct from foreign_after then raise exception 'Another business accounting changed'; end if;
 select count(*),coalesce(sum(b.amount),0) into bill_count_after,bill_total_after
   from ap_bills b join suppliers s on s.id=b.supplier_id
  where b.business_id=business and s.notes=import_run and s.code in ('T8-ING','T8-BEV');
 -- Amounts and due dates stay intact; only payment/status fields can change.
 if bill_count_before<>bill_count_after or bill_total_before<>bill_total_after then
  raise exception 'Team 8 bill totals changed';
 end if;
 if needs_auth then revoke anon from glazed_executor; end if;
 insert into team8_ap_result values((
  select jsonb_build_object('run',marker,'status','rehearsed','as_of',as_of,
    'paid_bill_count',p.bill_count,'paid_total',p.paid_total,
    'remaining_open_count',o.open_count,'remaining_open_balance',o.open_balance,
    'remaining_overdue_count',o.overdue_count,'cash_balance',cash_balance)
   from (select count(distinct p.bill_id) bill_count,coalesce(sum(p.amount),0) paid_total
           from ap_payments p join journal_entries j on j.id=p.journal_entry_id
          where p.business_id=business and j.business_id=business and j.source_type='ap_payment' and j.memo like marker||'%') p
   cross join (select count(*) filter(where b.status='open') open_count,
                      coalesce(sum(b.amount-b.amount_paid) filter(where b.status='open'),0) open_balance,
                      count(*) filter(where b.status='open' and b.due_date<as_of) overdue_count
                 from ap_bills b join suppliers s on s.id=b.supplier_id
                where b.business_id=business and s.notes=import_run and s.code in ('T8-ING','T8-BEV')) o
  ));
end $$;

select result from team8_ap_result;
rollback;

