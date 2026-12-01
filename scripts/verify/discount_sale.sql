-- Full posting integration, including authenticated cashier and real stock/GL.
-- Run as postgres after all migrations. The entire fixture rolls back.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid(); cashier_id uuid := gen_random_uuid();
  tenant uuid; shop bigint; item bigint; sale_id bigint; entry_id bigint;
  prefix text := 'DISCOUNT-SALE-' || gen_random_uuid()::text;
  result jsonb; posted sales%rowtype; denied boolean := false;
  prior_sales bigint; prior_lines bigint; prior_txns bigint;
  prior_entries bigint; prior_gl bigint; prior_events bigint; prior_counters jsonb;
begin
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data) values
    (owner_id,owner_id::text||'@example.invalid',now(),'{}','{"registration_intent":"business"}'),
    (cashier_id,cashier_id::text||'@example.invalid',now(),'{}','{"registration_intent":"business"}');
  update platform_settings set business_registration_enabled=true where id;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  result := create_business(prefix,'Discount test shop','Test address',gen_random_uuid());
  tenant := (result->>'business_id')::uuid;
  perform set_config('glazed.business_id',tenant::text,true);
  select id into strict shop from locations where business_id=tenant;
  update locations set tax_rate=0.0725 where id=shop;
  insert into profiles(business_id,user_id,full_name,role)
    values(tenant,cashier_id,'Discount cashier','cashier');
  insert into items(sku,name,item_type,is_purchasable,is_sellable,list_price,uom)
    values(prefix,'Discount test item','raw',true,true,25,'each') returning id into item;
  perform _post_opening(jsonb_build_array(jsonb_build_object(
    'item_id',item,'location_id',shop,'qty',10,'unit_cost',3)),0,now());

  -- Exercise the public RPC as the actual browser role, not a postgres bypass.
  perform set_config('request.jwt.claim.sub',cashier_id::text,true);
  set local role authenticated;
  result := complete_sale(shop,jsonb_build_array(jsonb_build_object('item_id',item,'qty',4)),
    '{"code":" empglazed ","type":"pct","value":20}', '{"method":"card"}');
  reset role;
  sale_id := (result->>'sale_id')::bigint;
  select * into strict posted from sales where id=sale_id;
  if posted.business_id is distinct from tenant or posted.cashier_id is distinct from cashier_id
     or posted.subtotal is distinct from 100::numeric or posted.discount_total is distinct from 20::numeric
     or posted.tax_total is distinct from 5.8::numeric or posted.total is distinct from 85.8::numeric
     or (result->>'total')::numeric is distinct from 85.8::numeric then
    raise exception 'Discount sale header/customer charge is incorrect: %',result;
  end if;
  if (select sum(discount_amt) from sale_lines where sale_lines.sale_id=posted.id) is distinct from 20::numeric
     or (select sum(line_net) from sale_lines where sale_lines.sale_id=posted.id) is distinct from 80::numeric
     or (select sum(cogs_total) from sale_lines where sale_lines.sale_id=posted.id) is distinct from 12::numeric
     or (select qty_on_hand from inventory_balances where item_id=item and location_id=shop and condition='fresh') is distinct from 6::numeric
     or (select sum(qty_delta) from inventory_transactions where ref_type='sale' and ref_id=posted.id) is distinct from (-4)::numeric then
    raise exception 'Discount allocation, COGS or stock issue is incorrect';
  end if;
  entry_id := posted.journal_entry_id;
  if entry_id is null
     or (select count(*) from journal_lines where journal_lines.entry_id=posted.journal_entry_id)<>6
     or (select sum(debit-credit) from journal_lines where journal_lines.entry_id=posted.journal_entry_id) is distinct from 0::numeric
     or (select sum(debit) from journal_lines where journal_lines.entry_id=posted.journal_entry_id and account_code='1000') is distinct from 85.8::numeric
     or (select sum(debit) from journal_lines where journal_lines.entry_id=posted.journal_entry_id and account_code='4200') is distinct from 20::numeric
     or (select sum(credit) from journal_lines where journal_lines.entry_id=posted.journal_entry_id and account_code='2100') is distinct from 5.8::numeric then
    raise exception 'Discount sale GL is missing, unbalanced or incorrectly allocated';
  end if;

  -- A changed manager rate must reject the earlier preview before any posting.
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  perform save_discount_code('{"name":"Employee Discount","code":"EMPGlazed","percent":25}',
    (select id from discount_codes where code='EMPGlazed'));
  reset role;
  select count(*) into prior_sales from sales where business_id=tenant;
  select count(*) into prior_lines from sale_lines where business_id=tenant;
  select count(*) into prior_txns from inventory_transactions where business_id=tenant;
  select count(*) into prior_entries from journal_entries where business_id=tenant;
  select count(*) into prior_gl from journal_lines where business_id=tenant;
  select count(*) into prior_events from app_events where business_id=tenant;
  select coalesce(jsonb_agg(to_jsonb(c) order by c.prefix),'[]') into prior_counters
    from doc_sequences c where business_id=tenant;
  perform set_config('request.jwt.claim.sub',cashier_id::text,true);
  set local role authenticated;
  begin
    perform complete_sale(shop,jsonb_build_array(jsonb_build_object('item_id',item,'qty',1)),
      '{"code":"EMPGlazed","type":"pct","value":20}', '{"method":"card"}');
  exception when invalid_parameter_value then
    if sqlerrm not like 'Discount code changed.%' then raise; end if;
    denied := true;
  end;
  reset role;
  if not denied
     or (select count(*) from sales where business_id=tenant)<>prior_sales
     or (select count(*) from sale_lines where business_id=tenant)<>prior_lines
     or (select count(*) from inventory_transactions where business_id=tenant)<>prior_txns
     or (select count(*) from journal_entries where business_id=tenant)<>prior_entries
     or (select count(*) from journal_lines where business_id=tenant)<>prior_gl
     or (select count(*) from app_events where business_id=tenant)<>prior_events
     or (select coalesce(jsonb_agg(to_jsonb(c) order by c.prefix),'[]') from doc_sequences c where business_id=tenant) is distinct from prior_counters
     or (select qty_on_hand from inventory_balances where item_id=item and location_id=shop and condition='fresh') is distinct from 6::numeric then
    raise exception 'Stale code changed sale, stock, journal, event or document counter state';
  end if;
  raise notice 'PASS: authenticated code sale totals, stock/COGS, balanced GL and atomic stale-code rejection';
end $$;
set constraints all immediate;
rollback;
