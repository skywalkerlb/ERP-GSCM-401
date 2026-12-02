-- Applied 2026-12-02: June-October monthly; November first/second halves.
-- Committing ID maps and full original backups are private; replay guards prevent duplication.
-- Authorized Team 8 simulation only: June-November 2026 supplier history.
-- ALREADY-POSTED imported receipts are split by the frozen user-approved vendor map.
-- No purchasing/receiving/payment posting RPC is replayed and no stock is added.
-- Original document IDs remain on the largest allocation; additional allocations
-- receive their own PO/receipt/bill/payment/journal IDs and source provenance.
-- Payment dates are synthetic, redistributed around terms; current balances and
-- all receipt/P&L posting dates/amounts remain unchanged. Contacts are fictional.
-- Execute one month per reviewed transaction to bound lock/API duration.
-- Replace the month below for July-November. Default execution ROLLS BACK.
begin;
set local lock_timeout='5s';
set local statement_timeout='100s';
set local search_path=public;
set local glazed.supplier_history_month='2026-06-01';
-- November may use first (days 1-15) and second (days 16-30) to bound runtime.
set local glazed.supplier_history_part='all';
select set_config('glazed.business_id','00000000-0000-4000-8000-000000000001',true);
create temporary table vendor_profile(slot int,name text primary key,quote_days int,terms_days int,ontime_pct int,short_pct int,max_short_pct int,pay_ontime_pct int,contact text,email text,phone text,address text,skus text[]) on commit drop;
insert into vendor_profile values
(1,'Mill Company',3,30,94,15,8,90,'Avery Mills','orders@mill-company.example','(801) 555-0101','101 Mill Way, Demo City, UT 84000',array['T8-R-FLOUR']),
(2,'Best Donuts Co.',3,30,82,30,15,82,'Jordan Baker','orders@best-donuts.example','(801) 555-0102','202 Bakery Lane, Demo City, UT 84000',array['T8-R-FROSTING','T8-R-GLAZE']),
(3,'Wright Family Farm',4,30,91,20,12,88,'Morgan Wright','orders@wright-farm.example','(801) 555-0103','303 Honey Lane, Demo City, UT 84000',array['T8-R-HONEY','T8-R-HONEYCOMB']),
(4,'Udderly Good Milk Farm Co.',1,15,96,10,5,94,'Casey Meadow','orders@udderly-good.example','(801) 555-0104','404 Dairy Road, Demo City, UT 84000',array['T8-R-MILK','T8-R-BUTTER','T8-B-PLAIN','T8-B-STRAW','T8-B-CHOCO']),
(5,'Smith''s Shop',2,30,88,20,12,86,'Taylor Smith','orders@smiths-shop.example','(801) 555-0105','505 Market Street, Demo City, UT 84000',array['T8-R-OIL','T8-R-YEAST','T8-R-EGGS']),
(6,'Oreo Co.',4,30,85,35,15,85,'Riley Brooks','orders@oreo-demo.example','(801) 555-0106','606 Cookie Court, Demo City, UT 84000',array['T8-R-OREOS']),
(7,'Spiced Incorp.',5,30,68,55,25,76,'Cameron Sage','orders@spiced.example','(801) 555-0107','707 Spice Avenue, Demo City, UT 84000',array['T8-R-CINNAMON','T8-R-SALT','T8-R-SPICE','T8-R-SPRINKLES']),
(8,'Guam Cane Sugar',5,45,60,65,30,72,'Alex Rivera','orders@guam-cane.example','(801) 555-0108','808 Cane Drive, Demo City, UT 84000',array['T8-R-SUGAR']),
(9,'Monsters Inc.',3,30,78,35,18,80,'Jamie Green','orders@monsters-demo.example','(801) 555-0109','909 Beverage Boulevard, Demo City, UT 84000',array['T8-B-MONSTER']),
(10,'Webb Family Farm',2,15,92,20,10,92,'Reese Webb','orders@webb-farm.example','(801) 555-0110','110 Orchard Road, Demo City, UT 84000',array['T8-R-APPLES','T8-R-BLUEBERRIES']);
create temporary table history_result(result jsonb) on commit drop;

do $history$
declare
 business constant uuid:='00000000-0000-4000-8000-000000000001';
 import_run constant text:='team8-20260601-20261130-v1-simulated';
 marker constant text:='team8-supplier-history-20261202-v1';
 month_start date:=current_setting('glazed.supplier_history_month')::date;
 part text:=current_setting('glazed.supplier_history_part');
 range_start date; range_end date;
 as_of constant date:='2026-12-02';
 expected_count int;
 g record; cfg vendor_profile%rowtype;
 v_po purchase_orders%rowtype; v_rcpt po_receipts%rowtype; v_bill ap_bills%rowtype; v_pay ap_payments%rowtype;
 new_po bigint; new_rcpt bigint; new_bill bigint; new_pay bigint; receipt_j bigint; payment_j bigint;
 seed int; quote_days int; actual_days int; sent_day date; expected_day date; due_day date; paid_day date;
 is_short boolean; extra_fraction numeric; old_po_total numeric;
 immutable_before text; immutable_after text; foreign_before text; foreign_after text;
 gl_before jsonb; gl_after jsonb; receipt_gl_before jsonb; receipt_gl_after jsonb;
 old_receipt_total numeric; old_paid_total numeric; old_open_total numeric;
 new_receipt_total numeric; new_paid_total numeric; new_open_total numeric;
begin
 perform pg_advisory_xact_lock(84012026);
 perform 1 from businesses where id=business and name='Glazed Team 8' for update;
 if not found then raise exception 'Exact Team 8 business missing';end if;
 if month_start not in(date '2026-06-01',date '2026-07-01',date '2026-08-01',date '2026-09-01',date '2026-10-01',date '2026-11-01') then raise exception 'Month outside authorized six-month period';end if;
 if part not in('all','first','second') or (part<>'all' and month_start<>date '2026-11-01') then raise exception 'Invalid bounded history partition';end if;
 range_start:=case when part='second' then month_start+15 else month_start end;
 range_end:=case when part='first' then month_start+15 else (month_start+interval '1 month')::date end;
 if (now() at time zone 'America/Denver')::date<>as_of then raise exception 'Simulation as-of date changed; review before running';end if;
 if exists(select 1 from purchase_orders where business_id=business and source='sim' and notes like marker||'%' and notes like '%source-month='||month_start::text||'%' and (part='all' or notes like '%source-part='||part||';%')) then raise exception 'Month already rebuilt; do not duplicate';end if;
 if (select count(*) from suppliers where business_id=business and is_active)<>10 or
    (select count(*) from vendor_profile v join suppliers s on s.name=v.name and s.business_id=business and s.is_active)<>10 or
    (select count(*) from item_suppliers where business_id=business)<>22 then raise exception 'Expected approved ten-vendor/22-item catalog';end if;
 create temporary table frozen_map on commit drop as
  select i.id item_id,s.id supplier_id,v.name,v.slot from vendor_profile v cross join lateral unnest(v.skus) wanted(sku)
   join items i on i.sku=wanted.sku and i.business_id=business join suppliers s on s.business_id=business and s.name=v.name and s.is_active;
 if (select count(*) from frozen_map)<>22 or exists(select 1 from frozen_map m join items i on i.id=m.item_id where i.preferred_supplier_id is distinct from m.supplier_id) then raise exception 'Approved SKU mapping changed';end if;
 create unique index on frozen_map(item_id);
 create temporary table old_po on commit drop as
  select * from purchase_orders where business_id=business and source='sim' and notes=import_run and supplier_id in(16,17)
   and created_on>=range_start and created_on<range_end;
 expected_count:=case extract(month from month_start)::int when 6 then 150 when 7 then 162 when 8 then 156 when 9 then 156 when 10 then 162 when 11 then case part when 'first' then 72 when 'second' then 84 else 156 end end;
 if (select count(*) from old_po)<>expected_count or exists(select 1 from old_po where status<>'received') then raise exception 'Imported month changed; expected % received POs',expected_count;end if;
 create unique index on old_po(id);
 perform 1 from purchase_orders x join old_po o on o.id=x.id and o.business_id=x.business_id for update of x;
 create temporary table old_lines on commit drop as select l.* from po_lines l join old_po p on p.id=l.po_id and p.business_id=l.business_id;
 create index on old_lines(po_id);create unique index on old_lines(id);
 create temporary table old_rcpt on commit drop as select r.* from po_receipts r join old_po p on p.id=r.po_id and p.business_id=r.business_id;
 create unique index on old_rcpt(id);create index on old_rcpt(po_id);
 create temporary table old_rl on commit drop as select l.* from po_receipt_lines l join old_rcpt r on r.id=l.receipt_id and r.business_id=l.business_id;
 create index on old_rl(po_line_id);create unique index on old_rl(id);
 create temporary table old_bill on commit drop as select b.* from ap_bills b join old_po p on p.id=b.po_id and p.business_id=b.business_id;
 create index on old_bill(po_id);
 create temporary table old_pay on commit drop as select p.* from ap_payments p join old_bill b on b.id=p.bill_id and b.business_id=p.business_id;
 create index on old_pay(bill_id);
 create temporary table old_inv on commit drop as select x.* from inventory_transactions x join old_rcpt r on r.id=x.ref_id and r.business_id=x.business_id where x.ref_type='po_receipt';
 create unique index on old_inv(id);create index on old_inv(ref_line_id);
 if (select count(*) from old_rcpt)<>expected_count or (select count(*) from old_bill)<>expected_count or
    exists(select 1 from old_po p where (select count(*) from old_rcpt r where r.po_id=p.id)<>1 or (select count(*) from old_bill b where b.po_id=p.id)<>1) or
    exists(select 1 from old_lines where qty_ordered<>qty_received or qty_cancelled<>0) or
    exists(select 1 from old_lines l where not exists(select 1 from frozen_map m where m.item_id=l.item_id)) or
    exists(select 1 from old_bill b where amount_paid not in(0,amount) or amount<=0 or (status='paid')<>(amount=amount_paid) or
      (select count(*) from old_pay p where p.bill_id=b.id)<>case when b.status='paid' then 1 else 0 end) or
    exists(select 1 from old_pay p join old_bill b on b.id=p.bill_id where p.amount<>b.amount) then raise exception 'Source receipt/quantity/payment assumptions changed';end if;
 if exists(select 1 from old_bill b join old_rcpt r on r.id=b.receipt_id where b.amount<>r.amount or b.po_id<>r.po_id) or
    exists(select 1 from old_rcpt r where r.amount<>(select sum(l.value) from old_rl l where l.receipt_id=r.id)) or
    (select count(*) from old_lines)<>(select count(*) from old_rl) or (select count(*) from old_inv)<>(select count(*) from old_rl) then raise exception 'Source receipt/bill/inventory values do not reconcile';end if;
 create temporary table old_journal_ids on commit drop as select journal_entry_id id from old_rcpt union select journal_entry_id from old_pay;
 create unique index on old_journal_ids(id);
 if exists(select 1 from old_rcpt r join journal_entries j on j.id=r.journal_entry_id where j.business_id<>business or j.source_type<>'receipt' or j.source_id<>r.id or
    (select count(*) from journal_lines l where l.entry_id=j.id)<>2 or
    not exists(select 1 from journal_lines l where l.entry_id=j.id and l.account_code='1200' and l.location_id=r.location_id and l.debit=r.amount and l.credit=0) or
    not exists(select 1 from journal_lines l where l.entry_id=j.id and l.account_code='2000' and l.location_id=r.location_id and l.credit=r.amount and l.debit=0)) or
    exists(select 1 from old_pay p join journal_entries j on j.id=p.journal_entry_id where j.business_id<>business or j.source_type<>'ap_payment' or j.source_id<>p.id or
    (select count(*) from journal_lines l where l.entry_id=j.id)<>2 or
    not exists(select 1 from journal_lines l where l.entry_id=j.id and l.account_code='2000' and l.location_id is null and l.debit=p.amount and l.credit=0) or
    not exists(select 1 from journal_lines l where l.entry_id=j.id and l.account_code='1000' and l.location_id is null and l.credit=p.amount and l.debit=0)) then raise exception 'Source journal shape changed';end if;
 -- Any other use of the journals would require a broader reference migration.
 if exists(select 1 from po_receipts x join old_journal_ids j on j.id=x.journal_entry_id where not exists(select 1 from old_rcpt o where o.id=x.id)) or
    exists(select 1 from ap_payments x join old_journal_ids j on j.id=x.journal_entry_id where not exists(select 1 from old_pay o where o.id=x.id)) or
    exists(select 1 from inventory_transactions x join old_journal_ids j on j.id=x.journal_entry_id where not exists(select 1 from old_inv o where o.id=x.id)) or
    exists(select 1 from sales x join old_journal_ids j on j.id=x.journal_entry_id) or
    exists(select 1 from returns x join old_journal_ids j on j.id=x.journal_entry_id) or
    exists(select 1 from expenses x join old_journal_ids j on j.id=x.journal_entry_id) then raise exception 'Shared journal outside simulation cohort';end if;
 select md5(coalesce(string_agg(md5((to_jsonb(x)-'ref_id'-'journal_entry_id')::text),'' order by x.id),'')) into immutable_before from inventory_transactions x join old_inv o on o.id=x.id where x.business_id=business;
 select md5(
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by item_id,location_id,condition),'') from inventory_balances x where business_id=business)||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by item_id),'') from item_costs x where business_id=business)) into foreign_before;
 create temporary table immutable_stock on commit drop as select foreign_before hash;
 select md5(
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from purchase_orders x where business_id<>business)||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from suppliers x where business_id<>business)||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from items x where business_id<>business)||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from ap_bills x where business_id<>business)) into foreign_before;
 select jsonb_agg(to_jsonb(q) order by account_code,location_id nulls first) into gl_before from
  (select account_code,location_id,sum(debit) debit,sum(credit) credit from journal_lines where business_id=business group by 1,2)q;
 select jsonb_agg(to_jsonb(q) order by entry_date,account_code,location_id nulls first) into receipt_gl_before from
  (select j.entry_date,l.account_code,l.location_id,sum(l.debit) debit,sum(l.credit) credit from journal_entries j join journal_lines l on l.entry_id=j.id and l.business_id=j.business_id
   where j.business_id=business and j.source_type<>'ap_payment' group by 1,2,3)q;
 select sum(amount),sum(amount_paid),sum(amount-amount_paid) into old_receipt_total,old_paid_total,old_open_total from old_bill;
 create temporary table allocations on commit drop as
  select q.*,row_number() over(partition by old_po_id order by amount desc,supplier_id)=1 as is_primary,
   null::bigint new_po_id,null::bigint new_rcpt_id,null::bigint new_bill_id,null::bigint new_pay_id,null::bigint new_receipt_jid,null::bigint new_payment_jid
  from(select l.po_id old_po_id,m.supplier_id,m.name,m.slot,sum(rl.value) amount
   from old_lines l join frozen_map m on m.item_id=l.item_id join old_rl rl on rl.po_line_id=l.id group by l.po_id,m.supplier_id,m.name,m.slot)q;
 create unique index on allocations(old_po_id,supplier_id);create unique index on allocations(new_po_id);
 if exists(select 1 from allocations where amount<=0) or (select count(distinct supplier_id) from allocations)<>10 then raise exception 'Missing vendor history or zero-value allocation';end if;
 for g in select * from allocations order by old_po_id,is_primary desc,supplier_id loop
  select * into strict cfg from vendor_profile where name=g.name;
  select * into strict v_po from old_po where id=g.old_po_id;
  select * into strict v_rcpt from old_rcpt where po_id=v_po.id;
  select * into strict v_bill from old_bill where po_id=v_po.id;
  v_pay:=null;select * into v_pay from old_pay where bill_id=v_bill.id;
  seed:=mod((v_po.id*37+cfg.slot*17),100)::int;
  quote_days:=cfg.quote_days+case when mod(seed,11)=0 then 1 else 0 end;
  actual_days:=case when seed<cfg.ontime_pct then greatest(1,quote_days-mod(seed,2)) else quote_days+1+mod(seed,case when cfg.slot in(7,8) then 6 else 4 end) end;
  sent_day:=v_rcpt.received_on-actual_days;expected_day:=sent_day+quote_days;
  due_day:=v_rcpt.received_on+cfg.terms_days;
  paid_day:=greatest(v_rcpt.received_on,least(as_of,due_day+case when mod(seed*3+7,100)<cfg.pay_ontime_pct then -mod(seed,4) else 1+mod(seed,10) end));
  is_short:=mod(seed*7+13,100)<cfg.short_pct;
  extra_fraction:=cfg.max_short_pct::numeric/100*(0.5+mod(seed,6)::numeric/10);
  if g.is_primary then
   new_po:=v_po.id;new_rcpt:=v_rcpt.id;new_bill:=v_bill.id;receipt_j:=v_rcpt.journal_entry_id;
   update purchase_orders set supplier_id=g.supplier_id,created_on=sent_day,created_at=(sent_day+time '09:00') at time zone 'America/Denver',
    sent_on=sent_day,expected_on=expected_day,quoted_lead_days=quote_days,payment_terms_label='Net '||cfg.terms_days,payment_terms_days=cfg.terms_days,
    lead_time_days_override=null,notes=marker||'; source-month='||month_start||'; source-part='||part||'; source-po='||v_po.po_number||'; import='||import_run||'; SIMULATED'
    where business_id=business and id=new_po;
  else
   insert into purchase_orders(business_id,po_number,supplier_id,ship_to_location_id,status,source,created_on,created_at,created_by,sent_on,expected_on,quoted_lead_days,payment_terms_label,payment_terms_days,notes)
   values(business,_next_doc_no('PO'),g.supplier_id,v_po.ship_to_location_id,'received','sim',sent_day,(sent_day+time '09:00') at time zone 'America/Denver',v_po.created_by,sent_day,expected_day,quote_days,'Net '||cfg.terms_days,cfg.terms_days,
     marker||'; source-month='||month_start||'; source-part='||part||'; source-po='||v_po.po_number||'; import='||import_run||'; SIMULATED') returning id into new_po;
   insert into po_receipts(business_id,receipt_no,po_id,location_id,received_on,received_at,received_by,amount,created_at)
   values(business,_next_doc_no('RCV'),new_po,v_rcpt.location_id,v_rcpt.received_on,v_rcpt.received_at,v_rcpt.received_by,g.amount,v_rcpt.created_at) returning id into new_rcpt;
   receipt_j:=_post_journal(v_rcpt.received_on,'receipt',new_rcpt,marker||': SIMULATED receipt for '||g.name,jsonb_build_array(
    jsonb_build_object('account','1200','location_id',v_rcpt.location_id,'debit',g.amount,'credit',0),
    jsonb_build_object('account','2000','location_id',v_rcpt.location_id,'debit',0,'credit',g.amount)));
   insert into ap_bills(business_id,supplier_id,po_id,receipt_id,bill_date,due_date,amount,amount_paid,status,created_at)
   values(business,g.supplier_id,new_po,new_rcpt,v_bill.bill_date,due_day,g.amount,case when v_bill.status='paid' then g.amount else 0 end,v_bill.status,v_bill.created_at) returning id into new_bill;
  end if;
  -- Stable line IDs retain original received quantities, costs and receipt values.
  update po_lines l set po_id=new_po,expected_on=expected_day,quoted_lead_days=quote_days,
   qty_ordered=o.qty_ordered+case when is_short then case when i.uom='each' then ceil(o.qty_ordered*extra_fraction) else greatest(0.001,round(o.qty_ordered*extra_fraction,3)) end else 0 end,
   qty_cancelled=case when is_short then case when i.uom='each' then ceil(o.qty_ordered*extra_fraction) else greatest(0.001,round(o.qty_ordered*extra_fraction,3)) end else 0 end
   from old_lines o join frozen_map m on m.item_id=o.item_id join items i on i.id=o.item_id and i.business_id=o.business_id
   where l.business_id=business and l.id=o.id and o.po_id=v_po.id and m.supplier_id=g.supplier_id;
  update po_receipt_lines rl set receipt_id=new_rcpt from old_rl o join old_lines l on l.id=o.po_line_id join frozen_map m on m.item_id=l.item_id
   where rl.business_id=business and rl.id=o.id and l.po_id=v_po.id and m.supplier_id=g.supplier_id;
  update po_receipts set po_id=new_po,amount=g.amount,journal_entry_id=receipt_j where business_id=business and id=new_rcpt;
  if g.is_primary then
   update journal_lines set debit=case when account_code='1200' then g.amount else 0 end,credit=case when account_code='2000' then g.amount else 0 end where business_id=business and entry_id=receipt_j;
   update journal_entries set source_id=new_rcpt,memo=marker||': SIMULATED receipt for '||g.name where business_id=business and id=receipt_j;
   update ap_bills set supplier_id=g.supplier_id,po_id=new_po,receipt_id=new_rcpt,due_date=due_day,amount=g.amount,
     amount_paid=case when v_bill.status='paid' then g.amount else 0 end where business_id=business and id=new_bill;
  end if;
  update inventory_transactions x set ref_id=new_rcpt,journal_entry_id=receipt_j
   from old_inv o join old_lines l on l.id=o.ref_line_id join frozen_map m on m.item_id=l.item_id
   where x.business_id=business and x.id=o.id and l.po_id=v_po.id and m.supplier_id=g.supplier_id;
  if v_bill.status='paid' then
   if g.is_primary then
    new_pay:=v_pay.id;payment_j:=v_pay.journal_entry_id;
    update ap_payments set bill_id=new_bill,amount=g.amount,paid_on=paid_day where business_id=business and id=new_pay;
    update journal_entries set entry_date=paid_day,source_id=new_pay,memo=marker||': SIMULATED AP payment to '||g.name where business_id=business and id=payment_j;
    update journal_lines set debit=case when account_code='2000' then g.amount else 0 end,credit=case when account_code='1000' then g.amount else 0 end where business_id=business and entry_id=payment_j;
   else
    insert into ap_payments(business_id,bill_id,paid_on,amount,method,created_at,created_by) values(business,new_bill,paid_day,g.amount,v_pay.method,v_pay.created_at,v_pay.created_by) returning id into new_pay;
    payment_j:=_post_journal(paid_day,'ap_payment',new_pay,marker||': SIMULATED AP payment to '||g.name,jsonb_build_array(
     jsonb_build_object('account','2000','debit',g.amount,'credit',0),jsonb_build_object('account','1000','debit',0,'credit',g.amount)));
    update ap_payments set journal_entry_id=payment_j where business_id=business and id=new_pay;
   end if;
  else new_pay:=null;payment_j:=null;
  end if;
  select sum(round(qty_ordered*unit_cost,2)) into old_po_total from po_lines where business_id=business and po_id=new_po;
  update purchase_orders set total=old_po_total,status=case when is_short then 'closed' else 'received' end where business_id=business and id=new_po;
  update allocations set new_po_id=new_po,new_rcpt_id=new_rcpt,new_bill_id=new_bill,new_pay_id=new_pay,new_receipt_jid=receipt_j,new_payment_jid=payment_j where old_po_id=v_po.id and supplier_id=g.supplier_id;
 end loop;
 analyze allocations;
 -- The retained primary PO still held other groups' lines until the loop finished.
 -- Recompute all final headers after every destination line has moved.
 update purchase_orders p set total=q.amount from
  (select l.po_id,sum(round(l.qty_ordered*l.unit_cost,2)) amount from po_lines l join allocations a on a.new_po_id=l.po_id and l.business_id=business group by l.po_id)q
  where p.business_id=business and p.id=q.po_id;
 if exists(select 1 from allocations a join purchase_orders p on p.id=a.new_po_id where p.total is distinct from
   (select sum(round(l.qty_ordered*l.unit_cost,2)) from po_lines l where l.business_id=business and l.po_id=p.id)) then raise exception 'Final PO header/line totals mismatch';end if;
 -- Future ordering and the displayed supplier quote use the same fictional profile.
 update suppliers s set contact_name=v.contact,email=v.email,phone=v.phone,address=v.address,
   terms_days=v.terms_days,terms_label='Net '||v.terms_days,quoted_lead_time_days=v.quote_days,
   notes=case when position(marker in coalesce(s.notes,''))>0 then s.notes else coalesce(s.notes||E'\n','')||marker||': SIMULATED vendor contacts, terms and delivery performance for June-November 2026. Not actual vendor commitments.' end
  from vendor_profile v where s.business_id=business and s.name=v.name and s.is_active;
 update item_suppliers x set quoted_lead_time_days=v.quote_days from frozen_map m join vendor_profile v on v.slot=m.slot where x.business_id=business and x.item_id=m.item_id and x.supplier_id=m.supplier_id;
 update items i set lead_time_days=v.quote_days from frozen_map m join vendor_profile v on v.slot=m.slot where i.business_id=business and i.id=m.item_id;
 -- Reconcile every source slice before checking global balances.
 if exists(select 1 from old_rcpt r where r.amount is distinct from (select sum(a.amount) from allocations a where a.old_po_id=r.po_id)) or
    exists(select 1 from old_lines o join po_lines l on l.id=o.id where (to_jsonb(l)-'po_id'-'expected_on'-'quoted_lead_days'-'qty_ordered'-'qty_cancelled') is distinct from (to_jsonb(o)-'po_id'-'expected_on'-'quoted_lead_days'-'qty_ordered'-'qty_cancelled') or l.qty_ordered<>l.qty_received+l.qty_cancelled) or
    exists(select 1 from old_rl o join po_receipt_lines l on l.id=o.id where (to_jsonb(l)-'receipt_id') is distinct from (to_jsonb(o)-'receipt_id')) or
    exists(select 1 from allocations a join po_receipts r on r.id=a.new_rcpt_id join ap_bills b on b.id=a.new_bill_id where r.po_id<>a.new_po_id or b.po_id<>a.new_po_id or b.receipt_id<>r.id or b.supplier_id<>a.supplier_id or b.amount<>r.amount or r.amount<>a.amount or
      r.amount<>(select sum(l.value) from po_receipt_lines l where l.receipt_id=r.id) or b.amount_paid<>coalesce((select sum(p.amount) from ap_payments p where p.bill_id=b.id),0)) or
    exists(select 1 from allocations a join po_receipt_lines rl on rl.receipt_id=a.new_rcpt_id join po_lines l on l.id=rl.po_line_id where l.po_id<>a.new_po_id) then raise exception 'Document quantities, costs, receipt or billing allocation mismatch';end if;
 if exists(select 1 from old_inv o join inventory_transactions x on x.id=o.id join old_lines l on l.id=o.ref_line_id
   join frozen_map m on m.item_id=l.item_id join allocations a on a.old_po_id=l.po_id and a.supplier_id=m.supplier_id
   where x.ref_id is distinct from a.new_rcpt_id or x.journal_entry_id is distinct from a.new_receipt_jid) then raise exception 'Inventory receipt/journal destination mismatch';end if;
 select sum(b.amount),sum(b.amount_paid),sum(b.amount-b.amount_paid) into new_receipt_total,new_paid_total,new_open_total from allocations a join ap_bills b on b.id=a.new_bill_id;
 if (new_receipt_total,new_paid_total,new_open_total) is distinct from (old_receipt_total,old_paid_total,old_open_total) then raise exception 'Source AP/cash totals changed';end if;
 select md5(coalesce(string_agg(md5((to_jsonb(x)-'ref_id'-'journal_entry_id')::text),'' order by x.id),'')) into immutable_after from inventory_transactions x join old_inv o on o.id=x.id where x.business_id=business;
 if immutable_after<>immutable_before then raise exception 'Inventory movement quantity/value/date changed';end if;
 select md5(
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by item_id,location_id,condition),'') from inventory_balances x where business_id=business)||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by item_id),'') from item_costs x where business_id=business)) into foreign_after;
 if foreign_after<>(select hash from immutable_stock) then raise exception 'Stock balances/costs changed';end if;
 select md5(
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from purchase_orders x where business_id<>business)||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from suppliers x where business_id<>business)||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from items x where business_id<>business)||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from ap_bills x where business_id<>business)) into foreign_after;
 if foreign_after<>foreign_before then raise exception 'Other business data changed';end if;
 select jsonb_agg(to_jsonb(q) order by account_code,location_id nulls first) into gl_after from
  (select account_code,location_id,sum(debit) debit,sum(credit) credit from journal_lines where business_id=business group by 1,2)q;
 select jsonb_agg(to_jsonb(q) order by entry_date,account_code,location_id nulls first) into receipt_gl_after from
  (select j.entry_date,l.account_code,l.location_id,sum(l.debit) debit,sum(l.credit) credit from journal_entries j join journal_lines l on l.entry_id=j.id and l.business_id=j.business_id
   where j.business_id=business and j.source_type<>'ap_payment' group by 1,2,3)q;
 if gl_after is distinct from gl_before or receipt_gl_after is distinct from receipt_gl_before then raise exception 'GL account/location or receipt/P&L date totals changed';end if;
 if exists(select 1 from journal_entries j join journal_lines l on l.entry_id=j.id where j.business_id=business and j.memo like marker||'%' group by j.id having sum(l.debit)<>sum(l.credit)) then raise exception 'Unbalanced split journal';end if;
 set constraints all immediate;
 perform _emit_event('supplier.updated','suppliers',null,null,null,marker||': SIMULATED supplier history rebuilt for '||to_char(month_start,'Mon YYYY')||' ('||part||')');
 perform _emit_event('po.updated','purchase_order',null,null,null,marker||': PO/receipt/bill/payment history reconciled for '||to_char(month_start,'Mon YYYY')||' ('||part||')');
 perform _emit_event('item.updated','items',null,null,null,marker||': supplier/item lead quotes use labeled simulation profiles');
 insert into history_result values(jsonb_build_object('month',month_start,'part',part,'source_orders',expected_count,'supplier_orders',(select count(*) from allocations),
  'billed',new_receipt_total,'paid',new_paid_total,'open',new_open_total,'inventory_unchanged',true,'gl_totals_unchanged',true,
  'document_mapping',(select jsonb_agg(to_jsonb(a)||jsonb_build_object('old_receipt_id',r.id,'old_bill_id',b.id,'old_payment_id',p.id,'old_receipt_journal_id',r.journal_entry_id,'old_payment_journal_id',p.journal_entry_id) order by a.old_po_id,a.supplier_id)
    from allocations a join old_rcpt r on r.po_id=a.old_po_id join old_bill b on b.po_id=a.old_po_id left join old_pay p on p.bill_id=b.id),
  'suppliers',(select jsonb_agg(to_jsonb(x) order by name) from(select a.name,count(*) orders,sum(a.amount) receipts from allocations a group by a.name)x)));
end $history$;
select result from history_result;
rollback;
