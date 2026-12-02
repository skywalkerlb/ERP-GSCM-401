-- Already applied to Glazed Team 8 on 2026-12-02; guards prevent replay.
-- Follow-up Eggs assignment is recorded in team8-assign-eggs-smith.sql.
-- One-time Team 8 supplier replacement requested 2026-12-02.
-- Default ROLLBACK: review rehearsal output before applying a private COMMIT copy.
-- Preserves sent/received orders, receipts, AP/GL and stock. Old referenced suppliers
-- remain inactive for their historical documents; an unused supplier is deleted.
-- Eggs was omitted from the request and is intentionally left unassigned.
-- Existing quotes are carried forward as planning values, not new vendor quotes.
begin;
set local lock_timeout='5s';
set local statement_timeout='120s';
set local search_path=public;
select set_config('glazed.business_id','00000000-0000-4000-8000-000000000001',true);
create temporary table supplier_assignment(sku text primary key,supplier_name text not null) on commit drop;
insert into supplier_assignment values
 ( 'T8-R-FLOUR', 'Mill Company'),
 ( 'T8-R-FROSTING', 'Best Donuts Co.'),
 ( 'T8-R-GLAZE', 'Best Donuts Co.'),
 ( 'T8-R-HONEY', 'Wright Family Farm'),
 ( 'T8-R-HONEYCOMB', 'Wright Family Farm'),
 ( 'T8-R-MILK', 'Udderly Good Milk Farm Co.'),
 ( 'T8-B-PLAIN', 'Udderly Good Milk Farm Co.'),
 ( 'T8-B-STRAW', 'Udderly Good Milk Farm Co.'),
 ( 'T8-B-CHOCO', 'Udderly Good Milk Farm Co.'),
 ( 'T8-R-BUTTER', 'Udderly Good Milk Farm Co.'),
 ( 'T8-R-OIL', 'Smith''s Shop'),
 ( 'T8-R-YEAST', 'Smith''s Shop'),
 ( 'T8-R-OREOS', 'Oreo Co.'),
 ( 'T8-R-CINNAMON', 'Spiced Incorp.'),
 ( 'T8-R-SALT', 'Spiced Incorp.'),
 ( 'T8-R-SPICE', 'Spiced Incorp.'),
 ( 'T8-R-SPRINKLES', 'Spiced Incorp.'),
 ( 'T8-R-SUGAR', 'Guam Cane Sugar'),
 ( 'T8-B-MONSTER', 'Monsters Inc.'),
 ( 'T8-R-APPLES', 'Webb Family Farm'),
 ( 'T8-R-BLUEBERRIES', 'Webb Family Farm');
create temporary table supplier_replacement_result(result jsonb) on commit drop;

-- Hash supplier-linked history and non-Team-8 master/document rows before/after.
-- Compare stock/cost hashes and aggregate ledger/sales totals without serializing
-- every large historical ledger row through the hosted API timeout.
create function pg_temp.supplier_history_fingerprint() returns text language sql as $f$
 select md5(
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from purchase_orders x where id<>1122 and not (business_id='00000000-0000-4000-8000-000000000001' and notes is not distinct from 'team8-supplier-replacement-20261202-new-draft')) ||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from po_lines x where po_id<>1122 and po_id not in(select id from purchase_orders where business_id='00000000-0000-4000-8000-000000000001' and notes is not distinct from 'team8-supplier-replacement-20261202-new-draft')) ||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from po_receipts x) ||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by receipt_id,po_line_id),'') from po_receipt_lines x) ||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from ap_bills x) ||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from ap_payments x) ||
  (select count(*)::text from journal_entries x) ||
  (select concat_ws(':',count(*),sum(debit),sum(credit)) from journal_lines x) ||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by item_id,location_id,condition),'') from inventory_balances x) ||
  (select concat_ws(':',count(*),sum(qty_delta),sum(value_delta)) from inventory_transactions x) ||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by item_id),'') from item_costs x) ||
  (select concat_ws(':',count(*),sum(total)) from sales x) ||
  (select concat_ws(':',count(*),sum(qty)) from sale_lines x) ||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from items x where business_id<>'00000000-0000-4000-8000-000000000001') ||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by id),'') from suppliers x where business_id<>'00000000-0000-4000-8000-000000000001') ||
  (select coalesce(string_agg(md5(to_jsonb(x)::text),'' order by item_id,supplier_id),'') from item_suppliers x where business_id<>'00000000-0000-4000-8000-000000000001')
 )
$f$;

do $do$
declare
 business constant uuid:='00000000-0000-4000-8000-000000000001';
 marker constant text:='team8-supplier-replacement-20261202';
 before_history text; after_history text; before_items text;
 vendor record; new_supplier bigint; webb bigint; spiced bigint; new_po bigint;
 old_po purchase_orders%rowtype; old_supplier suppliers%rowtype;
 old_draft_lines jsonb; new_draft_lines jsonb; old_total numeric; result jsonb;
begin
 perform pg_advisory_xact_lock(84012026);
 perform 1 from businesses where id=business and name='Glazed Team 8' for update;
 if not found then raise exception 'Exact Team 8 business missing'; end if;
 perform 1 from suppliers where business_id=business for update;
 perform 1 from items where business_id=business for update;
 perform 1 from item_suppliers where business_id=business for update;
 perform 1 from purchase_orders where business_id=business and status='draft' for update;
 if (select count(*) from suppliers where business_id=business)<>3 or
    (select count(*) from suppliers where business_id=business and is_active and
       ((id=16 and code='T8-ING' and name='Simulated Ingredient Supplier' and notes='team8-20260601-20261130-v1-simulated') or
        (id=17 and code='T8-BEV' and name='Simulated Beverage Supplier' and notes='team8-20260601-20261130-v1-simulated') or
        (id=20 and code='FREEE' and name='Flour Supplier')))<>3 then
   raise exception 'Supplier catalog changed; re-review the replacement';
 end if;
 if (select count(*) from items where business_id=business and is_purchasable and is_active)<>22 or
    (select count(*) from supplier_assignment a join items i on i.sku=a.sku and i.business_id=business and i.is_active and i.is_purchasable)<>21 or
    (select count(*) from item_suppliers where business_id=business)<>22 or
    exists(select 1 from items i where business_id=business and is_purchasable and is_active and
      (i.preferred_supplier_id not in (16,17) or i.preferred_supplier_id is null or
       not exists(select 1 from item_suppliers x where x.business_id=business and x.item_id=i.id and x.supplier_id=i.preferred_supplier_id and x.is_preferred))) then
   raise exception 'Expected 22 current purchasing items/quotes';
 end if;
 if exists(select 1 from items where business_id=business and is_purchasable and is_active and sku<>'T8-R-EGGS' and sku not in(select sku from supplier_assignment)) then
   raise exception 'Unexpected unassigned purchasing item';
 end if;
 select * into strict old_po from purchase_orders where business_id=business and id=1122 and po_number='PO-01104' and status='draft' for update;
 if (select count(*) from purchase_orders where business_id=business and status='draft')<>1 or
    old_po.supplier_id<>16 or old_po.total<>3542.50 or
    (select count(*) from po_lines where business_id=business and po_id=1122)<>3 or
    exists(select 1 from po_lines where business_id=business and po_id=1122 and
       (qty_received<>0 or qty_cancelled<>0 or item_id not in(124,126,129))) or
    exists(select 1 from po_receipts where business_id=business and po_id=1122) or
    exists(select 1 from ap_bills where business_id=business and po_id=1122) then
   raise exception 'Unsent draft changed; re-review split';
 end if;
 select * into strict old_supplier from suppliers where business_id=business and id=16;
 select jsonb_agg(to_jsonb(l)-'po_id' order by id),sum(round(qty_ordered*unit_cost,2)) into old_draft_lines,old_total
   from po_lines l where business_id=business and po_id=1122;
 if old_total<>old_po.total then raise exception 'Draft lines do not reconcile'; end if;
 before_history:=pg_temp.supplier_history_fingerprint();
 select md5(string_agg(md5((to_jsonb(i)-'preferred_supplier_id')::text),'' order by id)) into before_items from items i where business_id=business;
 create temporary table previous_quotes on commit drop as
   select x.*,i.sku from item_suppliers x join items i on i.id=x.item_id and i.business_id=x.business_id
    where x.business_id=business and x.supplier_id=i.preferred_supplier_id;
 create temporary table new_vendor_ids(name text primary key,id bigint not null) on commit drop;
 for vendor in select distinct supplier_name from supplier_assignment order by supplier_name loop
   -- Trusted insert with NULL code invokes the normal per-business SUP counter.
   insert into suppliers(business_id,code,name,terms_label,terms_days,quoted_lead_time_days,notes)
    values(business,null,vendor.supplier_name,'Net 30',30,0,
      marker||': user-named supplier; carried-forward item costs, pack sizes and lead planning values; vendor contact/quotes not supplied') returning id into new_supplier;
   insert into new_vendor_ids values(vendor.supplier_name,new_supplier);
 end loop;
 insert into item_suppliers(business_id,item_id,supplier_id,supplier_sku,unit_cost,quoted_lead_time_days,pack_size,is_preferred)
 select business,q.item_id,n.id,null,q.unit_cost,q.quoted_lead_time_days,q.pack_size,true
   from previous_quotes q join supplier_assignment a on a.sku=q.sku join new_vendor_ids n on n.name=a.supplier_name;
 update items i set preferred_supplier_id=n.id from supplier_assignment a join new_vendor_ids n on n.name=a.supplier_name
  where i.business_id=business and i.sku=a.sku;
 update items set preferred_supplier_id=null where business_id=business and sku='T8-R-EGGS';
 delete from item_suppliers where business_id=business and supplier_id in(16,17,20);
 -- Preserve exact historical names/codes/notes/terms for documents and import guards.
 update suppliers set is_active=false where business_id=business and id in(16,17);
 if exists(select 1 from purchase_orders where business_id=business and supplier_id=20) or
    exists(select 1 from ap_bills where business_id=business and supplier_id=20) or
    exists(select 1 from items where business_id=business and preferred_supplier_id=20) or
    exists(select 1 from item_suppliers where business_id=business and supplier_id=20) then
   raise exception 'Unused supplier acquired references; cannot delete';
 end if;
 delete from suppliers where business_id=business and id=20;
 select id into strict webb from new_vendor_ids where name='Webb Family Farm';
 select id into strict spiced from new_vendor_ids where name='Spiced Incorp.';
 -- Capture legacy fallback terms/leads before changing the draft supplier or links.
 update po_lines l set quoted_lead_days=coalesce(l.quoted_lead_days,q.quoted_lead_time_days,old_supplier.quoted_lead_time_days)
  from previous_quotes q where l.business_id=business and l.po_id=1122 and l.item_id=q.item_id;
 insert into purchase_orders(business_id,po_number,supplier_id,ship_to_location_id,source,created_on,notes,created_at,created_by,
    payment_terms_label,payment_terms_days,lead_time_days_override,quoted_lead_days)
 values(business,_next_doc_no('PO'),spiced,old_po.ship_to_location_id,old_po.source,old_po.created_on,marker||'-new-draft',old_po.created_at,old_po.created_by,
    coalesce(old_po.payment_terms_label,old_supplier.terms_label),coalesce(old_po.payment_terms_days,old_supplier.terms_days),old_po.lead_time_days_override,
    coalesce(old_po.quoted_lead_days,old_po.lead_time_days_override,old_supplier.quoted_lead_time_days)) returning id into new_po;
 update po_lines set po_id=new_po where business_id=business and po_id=1122 and item_id=126;
 update purchase_orders p set supplier_id=webb,
   payment_terms_label=coalesce(old_po.payment_terms_label,old_supplier.terms_label),
   payment_terms_days=coalesce(old_po.payment_terms_days,old_supplier.terms_days),
   quoted_lead_days=coalesce(old_po.quoted_lead_days,old_po.lead_time_days_override,old_supplier.quoted_lead_time_days),
   total=(select sum(round(qty_ordered*unit_cost,2)) from po_lines where business_id=business and po_id=p.id)
  where p.business_id=business and p.id=1122;
 update purchase_orders p set total=(select sum(round(qty_ordered*unit_cost,2)) from po_lines where business_id=business and po_id=p.id)
  where p.business_id=business and p.id=new_po;
 if (select total from purchase_orders where id=1122)<>2926.50 or
    (select total from purchase_orders where id=new_po)<>616 or
    (select sum(total) from purchase_orders where business_id=business and id in(1122,new_po))<>old_total then
   raise exception 'Split draft totals changed';
 end if;
 -- Only lead snapshots and PO grouping may change on the original draft lines.
 select jsonb_agg(to_jsonb(l)-'po_id'-'quoted_lead_days' order by id) into new_draft_lines from po_lines l where business_id=business and po_id in(1122,new_po);
 if new_draft_lines is distinct from (select jsonb_agg(x-'quoted_lead_days' order by (x->>'id')::bigint) from jsonb_array_elements(old_draft_lines)x) then
   raise exception 'Draft line identity, quantity or price changed';
 end if;
 if (select count(*) from suppliers where business_id=business and is_active)<>10 or
    exists(select 1 from supplier_assignment a join items i on i.sku=a.sku and i.business_id=business join new_vendor_ids n on n.name=a.supplier_name
      where i.preferred_supplier_id<>n.id or not exists(select 1 from item_suppliers x where x.business_id=business and x.item_id=i.id and x.supplier_id=n.id and x.is_preferred)) or
    (select count(*) from item_suppliers where business_id=business)<>21 or
    exists(select 1 from previous_quotes q join item_suppliers x on x.business_id=business and x.item_id=q.item_id
      where x.unit_cost<>q.unit_cost or x.pack_size<>q.pack_size or x.quoted_lead_time_days is distinct from q.quoted_lead_time_days) then
   raise exception 'Active suppliers, preferred mapping or carried-forward quotes mismatch';
 end if;
 if before_items is distinct from (select md5(string_agg(md5((to_jsonb(i)-'preferred_supplier_id')::text),'' order by id)) from items i where business_id=business) then
   raise exception 'Non-supplier item settings changed';
 end if;
 after_history:=pg_temp.supplier_history_fingerprint();
 if before_history<>after_history then raise exception 'History or other-business fingerprint changed'; end if;
 perform _emit_event('supplier.updated','suppliers',null,null,null,marker||': ten active suppliers; historical suppliers archived and unused supplier deleted');
 perform _emit_event('item.updated','items',null,null,null,marker||': 21 approved preferred supplier links updated; Eggs unassigned');
 perform _emit_event('po.updated','purchase_order',1122,old_po.ship_to_location_id,null,marker||': PO-01104 retained for Webb Family Farm; sprinkles separated into PO '||new_po);
 perform _emit_event('po.created','purchase_order',new_po,old_po.ship_to_location_id,null,marker||': Spiced Incorp. draft split from PO-01104; combined quantity/value unchanged');
 insert into supplier_replacement_result values(jsonb_build_object('history_fingerprint',after_history,'active_suppliers',10,'mapped_items',21,
   'unassigned_item','Eggs','new_draft_id',new_po,'new_draft_number',(select po_number from purchase_orders where id=new_po),
   'draft_total',old_total,'suppliers',(select jsonb_agg(jsonb_build_object('id',s.id,'code',s.code,'name',s.name,'items',(select jsonb_agg(i.name order by i.name) from items i where i.business_id=business and i.preferred_supplier_id=s.id)) order by s.name) from suppliers s where s.business_id=business and s.is_active)));
 -- Restore the existing notes once the immutable-history fingerprint excluded the new draft.
 update purchase_orders set notes=old_po.notes where business_id=business and id=new_po;
end $do$;
select result from supplier_replacement_result;
rollback;
