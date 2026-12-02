-- Run as postgres/supabase_admin against a migrated disposable database.
-- All fixtures/postings roll back. Identity sequences can advance.
-- psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/verify/purchase_order_terms.sql
begin;
set local statement_timeout = '60s';
set local lock_timeout = '5s';
set local search_path = public;

-- Full tenant state detects partial documents, counters, events or postings on failure.
create temporary view purchase_order_terms_state as select jsonb_build_object(
  'orders', (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]'::jsonb) from public.purchase_orders t where business_id = public._active_business_id()),
  'lines', (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]'::jsonb) from public.po_lines t where business_id = public._active_business_id()),
  'receipts', (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]'::jsonb) from public.po_receipts t where business_id = public._active_business_id()),
  'receipt_lines', (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]'::jsonb) from public.po_receipt_lines t where business_id = public._active_business_id()),
  'bills', (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]'::jsonb) from public.ap_bills t where business_id = public._active_business_id()),
  'journals', (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]'::jsonb) from public.journal_entries t where business_id = public._active_business_id()),
  'journal_lines', (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]'::jsonb) from public.journal_lines t where business_id = public._active_business_id()),
  'events', (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]'::jsonb) from public.app_events t where business_id = public._active_business_id()),
  'counters', (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]'::jsonb) from public.doc_sequences t where business_id = public._active_business_id()),
  'inventory', (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]'::jsonb) from public.inventory_transactions t where business_id = public._active_business_id()),
  'balances', (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]'::jsonb) from public.inventory_balances t where business_id = public._active_business_id()),
  'costs', (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]'::jsonb) from public.item_costs t where business_id = public._active_business_id()),
  'suppliers', (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]'::jsonb) from public.suppliers t where business_id = public._active_business_id()),
  'supply', (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]'::jsonb) from public.item_suppliers t where business_id = public._active_business_id())
) as snapshot;

do $test$
declare
  v_business uuid := gen_random_uuid();
  v_foreign uuid := gen_random_uuid();
  v_manager uuid := gen_random_uuid();
  v_cashier uuid := gen_random_uuid();
  v_shop bigint; v_supplier bigint; v_other_supplier bigint;
  v_item bigint; v_second bigint; v_third bigint;
  v_custom bigint; v_auto bigint; v_legacy bigint; v_default bigint; v_bounds bigint;
  v_lines jsonb; v_receipt jsonb; v_case jsonb;
  v_before jsonb; v_after jsonb; v_masters jsonb;
  v_denied boolean; v_message text;
  v_sent date; v_bill bigint;
begin
  if current_user not in ('postgres', 'supabase_admin') then
    raise exception 'Run this fixture as postgres/supabase_admin.';
  end if;
  if exists (select 1 from pg_proc where oid in (
      'public.create_purchase_order_with_terms(bigint,bigint,jsonb,jsonb,text,text,timestamptz)'::regprocedure,
      'public.send_purchase_order(bigint,timestamptz)'::regprocedure,
      'public.receive_purchase_order(bigint,bigint,date,jsonb,timestamptz)'::regprocedure)
    and (pg_get_userbyid(proowner) <> 'glazed_executor' or not prosecdef
      or not ('search_path=public' = any(proconfig)))) then
    raise exception 'Purchasing owner/security/search_path drift.';
  end if;
  if has_function_privilege('anon', 'public.create_purchase_order_with_terms(bigint,bigint,jsonb,jsonb,text,text,timestamptz)', 'execute')
    or has_function_privilege('service_role', 'public.create_purchase_order_with_terms(bigint,bigint,jsonb,jsonb,text,text,timestamptz)', 'execute')
    or not has_function_privilege('authenticated', 'public.create_purchase_order_with_terms(bigint,bigint,jsonb,jsonb,text,text,timestamptz)', 'execute') then
    raise exception 'New RPC grants are incorrect.';
  end if;

  insert into auth.users(id,email,raw_user_meta_data) values
    (v_manager,v_manager::text||'@example.invalid','{"registration_intent":"business"}'),
    (v_cashier,v_cashier::text||'@example.invalid','{"registration_intent":"business"}');
  insert into businesses(id,name,slug) values
    (v_business,'PO terms rollback fixture','po-terms-'||v_business),
    (v_foreign,'PO terms foreign fixture','po-terms-'||v_foreign);
  perform set_config('glazed.business_id',v_business::text,true);
  perform set_config('request.headers',jsonb_build_object('x-business-id',v_business)::text,true);
  perform set_config('request.jwt.claim.sub',v_manager::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_manager,'role','authenticated')::text,true);
  insert into app_settings(business_id,id,business_name) values(v_business,1,'PO terms rollback fixture');
  insert into gl_accounts(business_id,code,name,type,statement,normal_side)
    select v_business,code,name,type,statement,normal_side from business_account_defaults;
  insert into locations(business_id,code,name,kind)
    values(v_business,'PO-TERMS','PO terms receiving','shop') returning id into v_shop;
  insert into profiles(business_id,user_id,full_name,role,home_location_id) values
    (v_business,v_manager,'PO manager','manager',v_shop),
    (v_business,v_cashier,'PO cashier','cashier',v_shop);
  insert into suppliers(business_id,code,name,terms_label,terms_days,quoted_lead_time_days)
    values(v_business,'TERMS','PO terms supplier','Net 30',30,3) returning id into v_supplier;
  insert into suppliers(business_id,code,name)
    values(v_foreign,'FOREIGN','Foreign supplier') returning id into v_other_supplier;
  insert into items(business_id,sku,name,item_type,is_purchasable)
    values(v_business,'PO-A','PO first item','raw',true) returning id into v_item;
  insert into items(business_id,sku,name,item_type,is_purchasable)
    values(v_business,'PO-B','PO second item','raw',true) returning id into v_second;
  insert into items(business_id,sku,name,item_type,is_purchasable)
    values(v_business,'PO-C','PO supplier fallback item','raw',true) returning id into v_third;
  insert into item_suppliers(business_id,item_id,supplier_id,unit_cost,quoted_lead_time_days) values
    (v_business,v_item,v_supplier,2,2), (v_business,v_second,v_supplier,3,5),
    (v_business,v_third,v_supplier,4,null);
  v_lines := jsonb_build_array(jsonb_build_object('item_id',v_item,'qty',2),
    jsonb_build_object('item_id',v_second,'qty',3),jsonb_build_object('item_id',v_third,'qty',1));
  select jsonb_build_object('supplier',to_jsonb(s), 'links',
    (select jsonb_agg(to_jsonb(x) order by item_id) from item_suppliers x where supplier_id=v_supplier))
    into v_masters from suppliers s where id=v_supplier;

  set local role authenticated;
  if auth_role() <> 'manager' or _is_system() then raise exception 'Expected actual scoped manager.'; end if;
  v_custom := create_purchase_order_with_terms(v_supplier,v_shop,v_lines,
    '{"terms_label":"  Net 45  ","terms_days":45,"lead_time_days":7}', 'Saved custom terms');
  v_auto := create_purchase_order_with_terms(v_supplier,v_shop,v_lines,'{"lead_time_days":null}');
  v_default := create_purchase_order_with_terms(v_supplier,v_shop,v_lines);
  v_legacy := create_purchase_order(v_supplier,v_shop,v_lines);
  v_bounds := create_purchase_order_with_terms(v_supplier,v_shop,v_lines,
    jsonb_build_object('terms_label',repeat('x',100),'terms_days',3650,'lead_time_days',0));
  perform create_purchase_order_with_terms(v_supplier,v_shop,v_lines,
    '{"terms_label":"Due now","terms_days":0,"lead_time_days":3650}');
  reset role;
  if not exists(select 1 from purchase_orders where id=v_custom and business_id=v_business
      and status='draft' and payment_terms_label='Net 45' and payment_terms_days=45
      and lead_time_days_override=7 and quoted_lead_days=7 and notes='Saved custom terms')
    or not exists(select 1 from purchase_orders where id=v_auto and payment_terms_label='Net 30'
      and payment_terms_days=30 and lead_time_days_override is null and quoted_lead_days=5)
    or not exists(select 1 from purchase_orders where id=v_default and payment_terms_days=30 and lead_time_days_override=3 and quoted_lead_days=3)
    or not exists(select 1 from purchase_orders where id=v_legacy and payment_terms_label is null
      and payment_terms_days is null and lead_time_days_override is null and quoted_lead_days is null)
    or exists(select 1 from po_lines where po_id=v_legacy and quoted_lead_days is not null)
    or (select array_agg(quoted_lead_days order by item_id) from po_lines where po_id=v_auto)
      is distinct from array[2,5,3] then
    raise exception 'Draft header/line snapshots, trimming or legacy compatibility failed.';
  end if;
  select jsonb_build_object('supplier',to_jsonb(s), 'links',
    (select jsonb_agg(to_jsonb(x) order by item_id) from item_suppliers x where supplier_id=v_supplier))
    into v_after from suppliers s where id=v_supplier;
  if v_after is distinct from v_masters then raise exception 'Creation changed supplier master data.'; end if;

  -- Mutate both supplier and item quotes AFTER saving drafts. Delete one link to
  -- prove send still schedules its saved line (no restrictive UPDATE FROM join).
  update suppliers set terms_label='Net 10', terms_days=10, quoted_lead_time_days=12 where id=v_supplier;
  update item_suppliers set quoted_lead_time_days=11 where supplier_id=v_supplier;
  delete from item_suppliers where supplier_id=v_supplier and item_id=v_second;
  set local role authenticated;
  perform send_purchase_order(v_custom);
  perform send_purchase_order(v_auto);
  perform send_purchase_order(v_legacy);
  v_receipt := receive_purchase_order(v_custom);
  reset role;
  select sent_on into v_sent from purchase_orders where id=v_custom;
  if exists(select 1 from po_lines where po_id=v_custom and expected_on is distinct from v_sent+7)
    or not exists(select 1 from purchase_orders where id=v_custom and expected_on=v_sent+7 and quoted_lead_days=7 and status='received')
    or not exists(select 1 from purchase_orders where id=v_auto and expected_on=sent_on+5 and quoted_lead_days=5)
    or exists(select 1 from po_lines l join purchase_orders p on p.id=l.po_id
      where l.po_id=v_auto and l.expected_on is distinct from p.sent_on+l.quoted_lead_days)
    or exists(select 1 from po_lines l join purchase_orders p on p.id=l.po_id
      where l.po_id=v_legacy and l.expected_on is distinct from p.sent_on+case when l.item_id=v_second then 12 else 11 end) then
    raise exception 'Sending did not honor override/snapshots/legacy live fallback.';
  end if;
  v_bill := (v_receipt->>'bill_id')::bigint;
  if not exists(select 1 from ap_bills where id=v_bill and po_id=v_custom
      and due_date=bill_date+45 and amount=17)
    or not exists(select 1 from po_receipts where id=(v_receipt->>'receipt_id')::bigint
      and po_id=v_custom and amount=17 and journal_entry_id is not null)
    or (select sum(qty_received) from po_lines where po_id=v_custom) is distinct from 6::numeric then
    raise exception 'Receipt/bill failed to retain 45-day terms or normal receipt postings.';
  end if;
  set local role authenticated;
  v_receipt := receive_purchase_order(v_auto);
  reset role;
  if not exists(select 1 from ap_bills where id=(v_receipt->>'bill_id')::bigint and due_date=bill_date+30) then
    raise exception 'Automatic PO lost its default payment terms snapshot.';
  end if;
  set local role authenticated;
  v_receipt := receive_purchase_order(v_legacy);
  reset role;
  if not exists(select 1 from ap_bills where id=(v_receipt->>'bill_id')::bigint and due_date=bill_date+10) then
    raise exception 'Legacy receipt no longer falls back to current supplier terms.';
  end if;
  -- Restore only fixture links so valid item validation cannot mask terms errors.
  insert into item_suppliers(business_id,item_id,supplier_id,unit_cost,quoted_lead_time_days)
    values(v_business,v_second,v_supplier,3,11);

  select snapshot into v_before from purchase_order_terms_state;
  for v_case in select value from jsonb_array_elements(jsonb_build_array(
    'null'::jsonb, '[]'::jsonb, '1'::jsonb, '"terms"'::jsonb,
    '{"terms_label":null}'::jsonb, '{"terms_label":123}'::jsonb, '{"terms_label":"  "}'::jsonb,
    jsonb_build_object('terms_label',repeat('x',101)),
    '{"terms_days":null}'::jsonb, '{"terms_days":-1}'::jsonb, '{"terms_days":3651}'::jsonb,
    '{"terms_days":1.5}'::jsonb, '{"terms_days":"45"}'::jsonb, '{"terms_days":true}'::jsonb,
    '{"lead_time_days":-1}'::jsonb, '{"lead_time_days":3651}'::jsonb,
    '{"lead_time_days":1.2}'::jsonb, '{"lead_time_days":"7"}'::jsonb, '{"lead_time_days":{}}'::jsonb,
    '{"terms_days":999999999999999999999999999}'::jsonb)) loop
    v_denied := false;
    set local role authenticated;
    begin
      perform create_purchase_order_with_terms(v_supplier,v_shop,v_lines,v_case);
    exception when invalid_parameter_value then v_denied := true;
    end;
    reset role;
    if not v_denied then raise exception 'Invalid terms were accepted: %',v_case; end if;
    select snapshot into v_after from purchase_order_terms_state;
    if v_after is distinct from v_before then raise exception 'Invalid terms changed tenant state: %',v_case; end if;
  end loop;

  -- The opt-in wrapper must still delegate ordinary PO validation atomically.
  for v_case in select value from jsonb_array_elements(jsonb_build_array(
    'null'::jsonb, '[]'::jsonb, jsonb_build_array(jsonb_build_object('item_id',v_item,'qty',0)),
    jsonb_build_array(jsonb_build_object('item_id',v_item,'qty',-1)))) loop
    v_denied := false;
    set local role authenticated;
    begin
      perform create_purchase_order_with_terms(v_supplier,v_shop,nullif(v_case,'null'::jsonb),'{}');
    exception when raise_exception then v_denied := true;
    end;
    reset role;
    if not v_denied then raise exception 'Invalid purchase lines were accepted: %',v_case; end if;
    select snapshot into v_after from purchase_order_terms_state;
    if v_after is distinct from v_before then raise exception 'Invalid lines changed tenant state.'; end if;
  end loop;

  -- A foreign supplier must be hidden even though its global bigint ID is known.
  v_denied := false;
  set local role authenticated;
  begin
    perform create_purchase_order_with_terms(v_other_supplier,v_shop,v_lines,'{}');
  exception when raise_exception then
    get stacked diagnostics v_message = message_text;
    if v_message <> 'Choose an active supplier.' then raise; end if;
    v_denied := true;
  end;
  reset role;
  if not v_denied then raise exception 'Foreign supplier was accepted.'; end if;
  select snapshot into v_after from purchase_order_terms_state;
  if v_after is distinct from v_before then raise exception 'Foreign supplier attempt changed tenant state.'; end if;
  perform set_config('request.jwt.claim.sub',v_cashier::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_cashier,'role','authenticated')::text,true);
  v_denied := false;
  set local role authenticated;
  begin
    perform create_purchase_order_with_terms(v_supplier,v_shop,v_lines,'{}');
  exception when insufficient_privilege then v_denied := true;
  end;
  reset role;
  if not v_denied then raise exception 'Cashier created a purchase order.'; end if;
  select snapshot into v_after from purchase_order_terms_state;
  if v_after is distinct from v_before then raise exception 'Cashier attempt changed tenant state.'; end if;
  if exists(select 1 from purchase_orders where business_id=v_foreign) then
    raise exception 'PO creation wrote foreign documents.';
  end if;
  set constraints all immediate;
  raise notice 'PASS: custom/default/automatic/legacy PO terms, saved leads without master links, receipt bills, bounds, atomic validation and tenant/role isolation';
end
$test$;
rollback;
