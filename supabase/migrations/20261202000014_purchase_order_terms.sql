-- Opt-in purchase-order terms. Existing orders and the legacy create RPC stay unchanged.
alter table public.purchase_orders
  add column payment_terms_label text check (payment_terms_label is null or
    (payment_terms_label = btrim(payment_terms_label) and char_length(payment_terms_label) between 1 and 100)),
  add column payment_terms_days integer check (payment_terms_days between 0 and 3650),
  add column lead_time_days_override integer check (lead_time_days_override between 0 and 3650);
alter table public.po_lines
  add column quoted_lead_days integer check (quoted_lead_days >= 0);

-- Omitted fields take supplier defaults; explicit lead_time_days:null keeps
-- automatic per-item delivery quotes. No supplier/item master data is updated.
create function public.create_purchase_order_with_terms(
  p_supplier bigint, p_ship_to bigint, p_lines jsonb, p_terms jsonb default null,
  p_notes text default null, p_source text default 'manual', p_at timestamptz default null
) returns bigint
language plpgsql security definer
set search_path = public
as $$
declare
  v_terms jsonb := coalesce(p_terms, '{}'::jsonb);
  v_key text;
  v_id bigint;
  sup suppliers%rowtype;
  v_label text;
  v_days integer;
  v_lead integer;
begin
  perform _require_role('{}');
  if jsonb_typeof(v_terms) <> 'object' then
    raise exception 'Purchase order terms must be an object.' using errcode = '22023';
  end if;
  if v_terms ? 'terms_label' then
    if jsonb_typeof(v_terms->'terms_label') <> 'string'
      or char_length(btrim(v_terms->>'terms_label')) not between 1 and 100 then
      raise exception 'Payment terms label must contain 1 to 100 characters.' using errcode = '22023';
    end if;
  end if;
  foreach v_key in array array['terms_days', 'lead_time_days'] loop
    if v_terms ? v_key and not (v_key = 'lead_time_days' and v_terms->v_key = 'null'::jsonb) then
      if jsonb_typeof(v_terms->v_key) <> 'number' or (v_terms->>v_key) !~ '^[0-9]+$' then
        raise exception '% must be a whole number from 0 to 3650.', v_key using errcode = '22023';
      end if;
      if (v_terms->>v_key)::numeric > 3650 then
        raise exception '% must be a whole number from 0 to 3650.', v_key using errcode = '22023';
      end if;
    end if;
  end loop;

  -- Reuse existing active supplier/destination, item, quantity, source and cost validation.
  -- The executor is subject to the same tenant RLS as the original RPC.
  v_id := _create_po(p_supplier, p_ship_to, p_lines, p_notes, p_source, p_at);
  select * into sup from suppliers where id = p_supplier for share;
  v_label := btrim(case when v_terms ? 'terms_label' then v_terms->>'terms_label' else sup.terms_label end);
  v_days := case when v_terms ? 'terms_days' then (v_terms->>'terms_days')::integer else sup.terms_days end;
  v_lead := case when v_terms ? 'lead_time_days' then (v_terms->>'lead_time_days')::integer else sup.quoted_lead_time_days end;

  update po_lines l set quoted_lead_days = coalesce(
    (select s.quoted_lead_time_days from item_suppliers s
      where s.item_id = l.item_id and s.supplier_id = p_supplier), sup.quoted_lead_time_days)
   where l.po_id = v_id;
  update purchase_orders set payment_terms_label = v_label, payment_terms_days = v_days,
    lead_time_days_override = v_lead,
    quoted_lead_days = coalesce(v_lead, (select max(l.quoted_lead_days) from po_lines l where l.po_id = v_id))
   where id = v_id;
  return v_id;
end $$;

create or replace function public.send_purchase_order(p_po_id bigint, p_at timestamptz default null) returns void
language plpgsql security definer
set search_path = public
as $$
declare
  po   purchase_orders%rowtype;
  sup  suppliers%rowtype;
  v_on date;
  v_exp date;
begin
  perform _require_role('{}');
  select * into po from purchase_orders where id = p_po_id for update;
  if not found then raise exception 'Purchase order not found.'; end if;
  if po.status <> 'draft' then raise exception '% is % and cannot be sent.', po.po_number, po.status; end if;
  select * into sup from suppliers where id = po.supplier_id;
  v_on := _bdate(_now(p_at));
  update po_lines l set expected_on = v_on + coalesce(
      po.lead_time_days_override, l.quoted_lead_days,
      (select s.quoted_lead_time_days from item_suppliers s
        where s.item_id = l.item_id and s.supplier_id = po.supplier_id),
      sup.quoted_lead_time_days)
   where l.po_id = p_po_id;
  select max(expected_on) into v_exp from po_lines where po_id = p_po_id;
  update purchase_orders set status = 'sent', sent_on = v_on, expected_on = v_exp, quoted_lead_days = v_exp - v_on
   where id = p_po_id;
  perform _emit_event('po.sent', 'purchase_order', p_po_id, po.ship_to_location_id, null,
    po.po_number || ' sent to ' || sup.name || ', expected ' || to_char(v_exp, 'Mon FMDD'), p_at);
end $$;

-- Original receiving function; only the bill due-date expression changes.
create or replace function public.receive_purchase_order(
  p_po_id bigint, p_location_id bigint default null, p_received_on date default null,
  p_lines jsonb default null, p_at timestamptz default null
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  po       purchase_orders%rowtype;
  sup      suppliers%rowtype;
  v_loc    bigint;
  v_at     timestamptz;
  v_on     date;
  v_rcpt   bigint;
  v_no     text;
  r        record;
  v_val    numeric;
  v_total  numeric := 0;
  v_n      int := 0;
  v_j      bigint;
  v_bill   bigint;
  v_open   int;
begin
  perform _require_role('{baker}');
  select * into po from purchase_orders where id = p_po_id for update;
  if not found then raise exception 'Purchase order not found.'; end if;
  if po.status = 'draft' then raise exception 'Send % before receiving against it.', po.po_number; end if;
  if po.status <> 'sent' then raise exception '% is % and has nothing left to receive.', po.po_number, po.status; end if;
  select * into sup from suppliers where id = po.supplier_id;
  v_loc := coalesce(p_location_id, po.ship_to_location_id);
  if not exists (select 1 from locations where id = v_loc and is_active) then raise exception 'Unknown receiving location.'; end if;
  v_at := case when p_at is null and p_received_on is not null and _is_system() then _ts_on(p_received_on, '09:00') else _now(p_at) end;
  v_on := case when _is_system() or p_received_on is null then coalesce(p_received_on, _bdate(v_at)) else least(p_received_on, _today()) end;

  perform _lock_items((select array_agg(distinct item_id) from po_lines where po_id = p_po_id));

  v_no := _next_doc_no('RCV');
  insert into po_receipts (receipt_no, po_id, location_id, received_on, received_at, received_by)
  values (v_no, p_po_id, v_loc, v_on, v_at, auth.uid()) returning id into v_rcpt;

  for r in
    select l.id as line_id, l.item_id, l.unit_cost, l.qty_ordered, l.qty_received, l.qty_cancelled,
           case when p_lines is null then l.qty_ordered - l.qty_received - l.qty_cancelled
                else (select coalesce(sum((e->>'qty')::numeric), 0) from jsonb_array_elements(p_lines) e
                       where (e->>'po_line_id')::bigint = l.id) end as qty
      from po_lines l where l.po_id = p_po_id order by l.item_id, l.id
  loop
    continue when r.qty = 0;
    if r.qty < 0 then raise exception 'Received quantity cannot be negative.'; end if;
    if r.qty > r.qty_ordered - r.qty_received - r.qty_cancelled then
      raise exception 'Only % of % still open on this order.',
        _fmt_qty(r.qty_ordered - r.qty_received - r.qty_cancelled), (select name from items where id = r.item_id); end if;
    select x.value_delta into v_val
      from _post_inventory(r.item_id, v_loc, 'fresh', r.qty, 'receipt_po', r.unit_cost, 'po_receipt', v_rcpt, r.line_id, null, v_at) x;
    insert into po_receipt_lines (receipt_id, po_line_id, qty, unit_cost, value)
    values (v_rcpt, r.line_id, r.qty, r.unit_cost, v_val);
    update po_lines set qty_received = qty_received + r.qty where id = r.line_id;
    v_total := v_total + v_val;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Enter a received quantity for at least one line.'; end if;
  if p_lines is not null and exists (
       select 1 from jsonb_array_elements(p_lines) e where not exists
         (select 1 from po_lines l where l.id = (e->>'po_line_id')::bigint and l.po_id = p_po_id)) then
    raise exception 'A received line is not on this purchase order.'; end if;

  update po_receipts set amount = v_total where id = v_rcpt;
  v_j := _post_journal(v_on, 'receipt', v_rcpt, 'Received ' || po.po_number || ' (' || v_no || ')', jsonb_build_array(
    jsonb_build_object('account', '1200', 'location_id', v_loc, 'debit', v_total, 'credit', 0),
    jsonb_build_object('account', '2000', 'location_id', v_loc, 'debit', 0, 'credit', v_total)));
  update po_receipts set journal_entry_id = v_j where id = v_rcpt;
  update inventory_transactions set journal_entry_id = v_j where ref_type = 'po_receipt' and ref_id = v_rcpt;

  if v_total > 0 then
    insert into ap_bills (supplier_id, po_id, receipt_id, bill_date, due_date, amount)
    values (po.supplier_id, p_po_id, v_rcpt, v_on, v_on + coalesce(po.payment_terms_days, sup.terms_days), v_total) returning id into v_bill;
  end if;

  select count(*) into v_open from po_lines where po_id = p_po_id and qty_received + qty_cancelled < qty_ordered;
  if v_open = 0 then update purchase_orders set status = 'received' where id = p_po_id; end if;

  perform _emit_event('po.received', 'purchase_order', p_po_id, v_loc, null,
    _actor_name() || ' received ' || v_n || case when v_n = 1 then ' line' else ' lines' end || ' from ' || sup.name
      || ' (' || po.po_number || case when v_open > 0 then ', partial' else '' end || ')', p_at);
  perform _emit_inventory_changed(v_loc, p_at);
  return jsonb_build_object('receipt_id', v_rcpt, 'receipt_no', v_no, 'amount', v_total, 'bill_id', v_bill,
    'po_status', (select status from purchase_orders where id = p_po_id));
end $$;

grant create on schema public to glazed_executor;
alter function public.create_purchase_order_with_terms(bigint,bigint,jsonb,jsonb,text,text,timestamptz) owner to glazed_executor;
alter function public.send_purchase_order(bigint,timestamptz) owner to glazed_executor;
alter function public.receive_purchase_order(bigint,bigint,date,jsonb,timestamptz) owner to glazed_executor;
revoke create on schema public from glazed_executor;
revoke all on function public.create_purchase_order_with_terms(bigint,bigint,jsonb,jsonb,text,text,timestamptz) from public,anon,service_role;
grant execute on function public.create_purchase_order_with_terms(bigint,bigint,jsonb,jsonb,text,text,timestamptz) to authenticated;

notify pgrst, 'reload schema';
