-- Validate POS codes again at posting; the browser never chooses a code's rate.
create function public._pos_code_discount(p_discount jsonb, p_lines jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare v_code text; v_pct numeric;
begin
  if p_discount is null or not (p_discount ? 'code') then return p_discount; end if;
  v_code := lower(btrim(p_discount->>'code'));
  v_pct := case v_code
    when 'empglazed' then 20
    when 'blkfri25' then 25
    when 'donutday10' then 10
    else null end;
  if v_pct is null then raise exception 'Code not recognized. Check the code and try again.'; end if;
  if exists(select 1 from jsonb_array_elements(p_lines) e where coalesce((e->>'discount_pct')::numeric,0) <> 0) then
    raise exception 'Remove manual discount overrides before applying a discount code.';
  end if;
  return jsonb_build_object('type','pct','value',v_pct);
end $$;
revoke all on function public._pos_code_discount(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public._pos_code_discount(jsonb,jsonb) to glazed_executor,service_role;

-- Same signature, cashier authorization and tenant-scoped executor as before.
create or replace function public.complete_sale(
  p_location_id bigint,
  p_lines jsonb,
  p_order_discount jsonb default null,
  p_payment jsonb default '{"method":"card"}',
  p_customer_id bigint default null,
  p_channel text default 'pos',
  p_ticket_count int default 1,
  p_at timestamptz default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_channel text := case when p_channel = 'history_batch' and _is_system() then 'history_batch' else 'pos' end;
begin
  perform _require_role('{cashier}');
  return _post_sale(p_location_id, p_lines, _pos_code_discount(p_order_discount,p_lines), coalesce(p_payment, '{"method":"card"}'),
                    p_customer_id, v_channel, p_at, null, case when v_channel = 'history_batch' then p_ticket_count else 1 end);
end $$;
