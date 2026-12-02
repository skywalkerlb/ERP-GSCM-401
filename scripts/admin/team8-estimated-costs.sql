-- One-time historical paid-cost estimates for the simulated Team 8 history.
-- Preview first: leave ROLLBACK in place. Apply only after backup and rehearsal
-- by using a reviewed private copy with the final ROLLBACK changed to COMMIT.
begin;
set local role postgres;
set local lock_timeout='10s';
set local statement_timeout='120s';
select set_config('glazed.business_id','00000000-0000-4000-8000-000000000001',true);
create temporary table team8_cost_result(result jsonb) on commit drop;

do $$
declare
 business constant uuid := '00000000-0000-4000-8000-000000000001';
 marker constant text := 'team8-estimated-costs-20260601-20261130-v1';
 cost record; expense_id bigint; journal_id bigint; inherited boolean; needs_auth boolean;
 foreign_before text; foreign_after text; sales_before text; sales_after text;
begin
 perform pg_advisory_xact_lock(84012026);
 perform 1 from businesses where id=business and name='Glazed Team 8' for update;
 if not found then raise exception 'Exact Team 8 business not found'; end if;
 if exists(select 1 from journal_entries where business_id=business and source_type='team8_estimated_cost' and memo like marker||'%') then
  insert into team8_cost_result values(jsonb_build_object('status','already applied','run',marker)); return;
 end if;
 if (select count(*) from locations where business_id=business and kind='shop' and is_active and name in ('Provo','Orem','Salt Lake'))<>3 then
  raise exception 'Expected the three active Team 8 shops';
 end if;
 if (select count(*) from sales where business_id=business and channel='history_batch' and business_date between '2026-06-01' and '2026-11-30')<>471 then
  raise exception 'Expected 471 historical shop-day sales';
 end if;
 if (select count(*) from gl_accounts where business_id=business and code in ('5050','5060','6110','6120','6300','6400','6500'))<>7 then
  raise exception 'Apply migration 20261202000010_realistic_cost_accounts before these costs';
 end if;
 select md5(
   (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'') from journal_entries x where business_id<>business)||
   (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'') from journal_lines x where business_id<>business)||
   (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'') from expenses x where business_id<>business)
 ) into foreign_before;
 select md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'')) into sales_before
   from sales x where business_id=business and channel='history_batch';

 create temporary table estimated_costs(
  expense_date date not null, location_id bigint not null, account_code text not null,
  amount numeric(12,2) not null, description text not null
 ) on commit drop;

 -- Payroll follows the existing seed model's 35.5â€“39.5% revenue range; use its
 -- midpoint (37.5%) and divide evenly between production and retail labor.
 -- Pay dates are the 1st and 15th; the lookback windows cover all six months.
 insert into estimated_costs
 select pay_date-1, s.location_id, account_code,
        round(sum(s.subtotal-s.discount_total)*0.375*share,2),
        description
   from (select d::date pay_date,
                case when extract(day from d)=15 then date_trunc('month',d)::date
                     else (date_trunc('month',d)-interval '1 month'+interval '14 days')::date end from_date
           from generate_series('2026-06-15'::date,'2026-12-01'::date,interval '1 day') g(d)
          where extract(day from d) in (1,15)) p
   join sales s on s.business_id=business and s.channel='history_batch' and s.business_date>=p.from_date and s.business_date<p.pay_date
   cross join (values ('5050'::text,0.5::numeric,'Estimated direct production payroll'),('6000',0.5,'Estimated retail payroll')) a(account_code,share,description)
  group by pay_date,s.location_id,account_code,share,description;

 -- Packaging is estimated at $0.10 per sold donut. Drink packaging is within
 -- the reseller item costs, so it is not counted again.
 insert into estimated_costs
 select s.business_date,s.location_id,'5060',round(sum(sl.qty)*0.10,2),'Estimated donut packaging ($0.10 per unit)'
   from sales s join sale_lines sl on sl.sale_id=s.id join items i on i.id=sl.item_id
  where s.business_id=business and s.channel='history_batch' and s.business_date between '2026-06-01' and '2026-11-30' and i.item_type='finished'
  group by s.business_date,s.location_id;

 -- Card fees use an illustrative 2.9% + $0.30 per simulated ticket.
 insert into estimated_costs
 select s.business_date,s.location_id,'6400',round(s.total*0.029+s.ticket_count*0.30,2),'Estimated card processing (2.9% + $0.30/ticket)'
   from sales s where s.business_id=business and s.channel='history_batch' and s.business_date between '2026-06-01' and '2026-11-30';

 -- Fixed monthly estimates by shop. Rent, utilities, insurance and supplies are
 -- accrued separately so the reports show the cost drivers.
 insert into estimated_costs
 select m.month_start,l.id,x.account_code,x.amount,x.description
   from generate_series('2026-06-01'::date,'2026-11-01'::date,interval '1 month') m(month_start)
   join locations l on l.business_id=business and l.kind='shop' and l.is_active
   join (values
    ('Provo','6110'::text,4300::numeric,'Estimated monthly rent'),('Orem','6110',3600,'Estimated monthly rent'),('Salt Lake','6110',4000,'Estimated monthly rent'),
    ('Provo','6120',350,'Estimated monthly utilities'),('Orem','6120',300,'Estimated monthly utilities'),('Salt Lake','6120',400,'Estimated monthly utilities'),
    ('Provo','6300',350,'Estimated monthly insurance'),('Orem','6300',350,'Estimated monthly insurance'),('Salt Lake','6300',350,'Estimated monthly insurance'),
    ('Provo','6500',250,'Estimated monthly shop supplies'),('Orem','6500',250,'Estimated monthly shop supplies'),('Salt Lake','6500',250,'Estimated monthly shop supplies')
   ) x(location_name,account_code,amount,description) on x.location_name=l.name;

 select pg_has_role('glazed_executor','anon','MEMBER'),not has_schema_privilege('glazed_executor','auth','USAGE') into inherited,needs_auth;
 if needs_auth then
  if inherited or exists(select 1 from pg_policies where schemaname='public' and 'anon'=any(roles)) then raise exception 'Review executor permissions before proceeding'; end if;
  grant anon to glazed_executor;
  if not has_schema_privilege('glazed_executor','auth','USAGE') then raise exception 'Temporary Auth access unavailable'; end if;
 end if;

 for cost in select * from estimated_costs where amount>0 order by expense_date,location_id,account_code loop
  insert into expenses(business_id,expense_date,account_code,amount,memo,location_id,created_by)
   values(business,cost.expense_date,cost.account_code,cost.amount,marker||' | SIMULATED ESTIMATE | '||cost.description,cost.location_id,null)
   returning id into expense_id;
  insert into journal_entries(business_id,entry_date,source_type,source_id,memo,created_by)
   values(business,cost.expense_date,'team8_estimated_cost',expense_id,marker||' | SIMULATED ESTIMATE | '||cost.description,null)
   returning id into journal_id;
  update expenses set journal_entry_id=journal_id where id=expense_id;
  insert into journal_lines(business_id,entry_id,account_code,location_id,debit,credit) values
    (business,journal_id,cost.account_code,cost.location_id,cost.amount,0),
    (business,journal_id,'1000',cost.location_id,0,cost.amount);
 end loop;

 if exists(select entry_id from journal_lines where business_id=business and entry_id in
    (select id from journal_entries where business_id=business and source_type='team8_estimated_cost' and memo like marker||'%')
    group by entry_id having sum(debit)<>sum(credit)) then raise exception 'Estimated cost journals are unbalanced'; end if;
 select md5(
   (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'') from journal_entries x where business_id<>business)||
   (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'') from journal_lines x where business_id<>business)||
   (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'') from expenses x where business_id<>business)
 ) into foreign_after;
 select md5(coalesce(string_agg(md5(to_jsonb(x)::text),'' order by md5(to_jsonb(x)::text)),'')) into sales_after
   from sales x where business_id=business and channel='history_batch';
 if foreign_before is distinct from foreign_after then raise exception 'Another business journal changed'; end if;
 if sales_before is distinct from sales_after then raise exception 'Team 8 sales history changed'; end if;
 if (select coalesce(sum(debit-credit),0) from journal_lines where business_id=business and account_code='1000')<0 then
  raise exception 'Estimated costs would make Team 8 cash negative';
 end if;
 if needs_auth then revoke anon from glazed_executor; end if;
 insert into team8_cost_result values((select jsonb_build_object('run',marker,'status','rehearsed','expense_rows',t.expense_rows,'estimated_total',round(t.estimated_total,2),'by_account',a.by_account)
   from (select jsonb_object_agg(account_code,total) by_account from (select account_code,sum(amount) total from estimated_costs group by account_code) z) a
   cross join (select count(*) expense_rows,sum(amount) estimated_total from estimated_costs) t));
end $$;

select result from team8_cost_result;
rollback;

