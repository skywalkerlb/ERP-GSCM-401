-- Run as postgres on an isolated database after all migrations; everything rolls back.
-- psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/verify/managed_discounts.sql
begin;
-- Exercise the private posting helper with complete_sale's executor/role boundary,
-- without requiring stock, accounting balances or a production sale fixture.
create function public._managed_discount_test_post(p_discount jsonb,p_lines jsonb default '[]') returns jsonb
language plpgsql security definer set search_path=public as $$
begin
  perform public._require_role('{cashier}');
  return public._pos_code_discount(p_discount,p_lines);
end $$;
grant create on schema public to glazed_executor;
alter function public._managed_discount_test_post(jsonb,jsonb) owner to glazed_executor;
revoke create on schema public from glazed_executor;
revoke all on function public._managed_discount_test_post(jsonb,jsonb) from public;
grant execute on function public._managed_discount_test_post(jsonb,jsonb) to authenticated;

do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); actor uuid:=gen_random_uuid();
  outsider uuid:=gen_random_uuid(); owner_a uuid:=gen_random_uuid();
  id_a uuid; id_b uuid; v_id uuid; result jsonb; denied boolean; r text; q text; invalid jsonb;
  v_name text:='Managed discounts '||gen_random_uuid()::text;
begin
  insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data) values
    (actor,actor::text||'@example.invalid','{}','{"registration_intent":"business"}'),
    (outsider,outsider::text||'@example.invalid','{}','{"registration_intent":"business"}'),
    (owner_a,owner_a::text||'@example.invalid','{}','{"registration_intent":"business"}');
  -- Trigger must work with no selected tenant and before owner membership exists.
  insert into public.businesses(id,name,slug) values
    (a,v_name,'discount-a-'||a::text),(b,v_name,'discount-b-'||b::text);
  if (select count(*) from discount_codes where business_id in(a,b))<>6 then
    raise exception 'New businesses did not receive three codes each';
  end if;
  if exists(select 1 from discount_codes where business_id in(a,b) and
    not ((code='EMPGlazed' and percent=20 and name='Employee Discount')
      or (code='BLKFRI25' and percent=25 and name='Black Friday')
      or (code='DonutDay10' and percent=10 and name='National Donut Day'))) then
    raise exception 'Seed definitions differ from contract';
  end if;
  perform set_config('glazed.business_id',a::text,true);
  insert into profiles(business_id,user_id,full_name,role) values
    (a,actor,'Discount actor','manager'),(a,owner_a,'Discount owner','owner');
  perform set_config('glazed.business_id',b::text,true);
  insert into profiles(business_id,user_id,full_name,role) values
    (b,actor,'Other business owner','owner'),(b,outsider,'Foreign manager','manager');
  select id into id_b from discount_codes where business_id=b and code='EMPGlazed';
  perform set_config('glazed.business_id',a::text,true);
  perform set_config('request.jwt.claim.sub',actor::text,true);
  set local role authenticated;
  id_a:=save_discount_code('{"name":"Weekend","code":"WEEKEND15","percent":15}');
  if (select count(*) from discount_codes)<>4 then raise exception 'Manager catalog leaked tenants or omitted codes'; end if;
  -- Input business_id/id cannot redirect an insert away from active context.
  v_id:=save_discount_code(jsonb_build_object('name','Scoped','code','SCOPED','percent',5,'business_id',b,'id',id_b));
  if not exists(select 1 from discount_codes where id=v_id and business_id=a) then raise exception 'Forged payload changed tenant'; end if;
  result:=resolve_discount_code(' weekend15 ');
  if result<>jsonb_build_object('id',id_a,'code','WEEKEND15','name','Weekend','percent',15) then raise exception 'Resolver contract/normalization failed'; end if;
  denied:=false;
  begin perform save_discount_code('{"name":"Duplicate","code":"weekend15","percent":1}');
  exception when unique_violation then denied:=true; end;
  if not denied then raise exception 'Case-insensitive duplicate accepted'; end if;
  for invalid in select value from jsonb_array_elements('[
    {"name":"","code":"VALID","percent":10},
    {"name":"Valid","code":"bad code","percent":10},
    {"name":"Valid","code":"","percent":10},
    {"name":"Valid","code":"VALID","percent":0},
    {"name":"Valid","code":"VALID","percent":100.01},
    {"name":"Valid","code":"VALID","percent":0.001},
    {"name":"Valid","code":"VALID","percent":17.555},
    {"name":"Valid","code":"VALID","percent":"NaN"}
  ]'::jsonb) union all select jsonb_build_object('name',repeat('x',101),'code','VALID','percent',10)
  union all select jsonb_build_object('name','Valid','code',repeat('x',41),'percent',10)
  loop
    denied:=false;
    begin perform save_discount_code(invalid); exception when invalid_parameter_value then denied:=true; end;
    if not denied then raise exception 'Invalid discount accepted: %',invalid; end if;
  end loop;
  denied:=false;
  begin perform save_discount_code('{"name":"Foreign","code":"FOREIGN","percent":5}',id_b);
  exception when no_data_found then denied:=true; end;
  if not denied then raise exception 'Manager edited foreign UUID'; end if;
  perform save_discount_code('{"name":"Weekend edited","code":"WEEKEND15","percent":17.55,"is_active":false}',id_a);
  if not exists(select 1 from discount_codes where id=id_a and not is_active and percent=17.55) then raise exception 'Manager update/deactivation failed'; end if;
  denied:=false;
  begin perform resolve_discount_code('WEEKEND15'); exception when invalid_parameter_value then denied:=true; end;
  if not denied then raise exception 'Inactive code resolved'; end if;
  perform save_discount_code('{"name":"Weekend edited","code":"WEEKEND15","percent":17.55,"is_active":true}',id_a);
  reset role;
  -- Same spelling is valid in another business; stored rates stay separate.
  perform set_config('glazed.business_id',b::text,true);
  set local role authenticated;
  perform save_discount_code('{"name":"Other weekend","code":"WEEKEND15","percent":30}');
  if (resolve_discount_code('WEEKEND15')->>'percent')::numeric<>30 then raise exception 'B rate missing'; end if;
  reset role;
  perform set_config('glazed.business_id',a::text,true);
  -- Actual authenticated role plus every app role; global B owner must not elevate A cashier.
  foreach r in array array['admin','manager','cashier','baker','customer'] loop
    update profiles set role=r::app_role where business_id=a and user_id=actor;
    set local role authenticated;
    if r in ('admin','manager') then
      perform save_discount_code(jsonb_build_object('name',r,'code','ROLE_'||r,'percent',100));
    else
      denied:=false;
      begin perform save_discount_code('{"name":"Forbidden","code":"FORBIDDEN","percent":5}');
      exception when insufficient_privilege then denied:=true; end;
      if not denied then raise exception '% managed a code',r; end if;
      if exists(select 1 from discount_codes) then raise exception '% listed manager catalog',r; end if;
      -- Table writes are RPC-only, including physical deletion.
      foreach q in array array['insert into discount_codes(name,code,percent) values(''Bad'',''BAD'',1)',
        'update discount_codes set percent=100','delete from discount_codes'] loop
        denied:=false;
        begin execute q; exception when insufficient_privilege then denied:=true; end;
        if not denied then raise exception '% directly wrote catalog',r; end if;
      end loop;
    end if;
    if r in ('admin','manager','cashier') then
      result:=public._managed_discount_test_post('{"code":" weekend15 ","type":"pct","value":17.55,"percent":99}');
      if result<>'{"type":"pct","value":17.55}'::jsonb then raise exception 'Client rate won or other tenant rate leaked'; end if;
      foreach q in array array['{"code":"WEEKEND15","type":"pct","value":15}',
        '{"code":"WEEKEND15","type":"amount","value":99}',
        '{"code":"WEEKEND15","type":"pct","value":"forged"}'] loop
        denied:=false;
        begin perform public._managed_discount_test_post(q::jsonb);
        exception when invalid_parameter_value then denied:=true; end;
        if not denied then raise exception 'Forged or stale preview rate accepted'; end if;
      end loop;
      denied:=false;
      begin perform public._managed_discount_test_post('{"code":"WEEKEND15"}','[{"discount_pct":1}]');
      exception when raise_exception then denied:=true; end;
      if not denied then raise exception 'Line discount stacked with code'; end if;
    else
      denied:=false;
      begin perform resolve_discount_code('EMPGlazed'); exception when insufficient_privilege then denied:=true; end;
      if not denied then raise exception '% resolved code',r; end if;
    end if;
    reset role;
  end loop;
  perform set_config('request.jwt.claim.sub',owner_a::text,true);
  set local role authenticated;
  perform save_discount_code('{"name":"Owner","code":"OWNER","percent":1}');
  reset role;
  -- No A membership: a forged context cannot resolve, list or manage A codes.
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  set local role authenticated;
  if exists(select 1 from discount_codes) then raise exception 'Foreign manager listed catalog'; end if;
  foreach q in array array['select resolve_discount_code(''EMPGlazed'')',
    'select save_discount_code(''{"name":"Bad","code":"BAD","percent":5}'')'] loop
    denied:=false;
    begin execute q; exception when insufficient_privilege or invalid_authorization_specification then denied:=true; end;
    if not denied then raise exception 'Foreign manager crossed tenant boundary'; end if;
  end loop;
  reset role;
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  foreach q in array array['select resolve_discount_code(''EMPGlazed'')',
    'select save_discount_code(''{"name":"Bad","code":"BAD","percent":5}'')','select * from discount_codes'] loop
    denied:=false;
    begin execute q; exception when insufficient_privilege then denied:=true; end;
    if not denied then raise exception 'Anonymous access accepted'; end if;
  end loop;
  reset role;
  -- Definer routines must never inherit postgres's RLS bypass.
  foreach q in array array['public.save_discount_code(jsonb,uuid)','public.resolve_discount_code(text)',
    'public._seed_business_discount_codes()','public._pos_code_discount(jsonb,jsonb)',
    'public.complete_sale(bigint,jsonb,jsonb,jsonb,bigint,text,integer,timestamptz,text)'] loop
    if (select pg_get_userbyid(proowner) from pg_proc where oid=q::regprocedure)<>'glazed_executor' then
      raise exception 'Unsafe routine owner: %',q;
    end if;
  end loop;
  if has_function_privilege('authenticated','public._pos_code_discount(jsonb,jsonb)','execute')
    or has_function_privilege('anon','public.resolve_discount_code(text)','execute')
    or exists(select 1 from pg_roles where rolname='glazed_executor' and (rolsuper or rolbypassrls or rolcanlogin)) then
    raise exception 'Excess routine/executor privileges';
  end if;
  if (select pg_get_functiondef('public.complete_sale(bigint,jsonb,jsonb,jsonb,bigint,text,integer,timestamptz,text)'::regprocedure)) not like '%_pos_code_discount%' then
    raise exception 'complete_sale no longer validates managed codes';
  end if;
  raise notice 'PASS: managed discounts roles, tenants, seeds, validation, authoritative rate, stacking and ownership';
end $$;
rollback;
