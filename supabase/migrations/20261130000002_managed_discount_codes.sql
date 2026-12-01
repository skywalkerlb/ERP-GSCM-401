-- Managed, tenant-local POS discounts. No date or usage restrictions.
create table public.discount_codes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null default public._active_business_id() references public.businesses(id),
  name text not null check (name = btrim(name) and length(name) between 1 and 100),
  code text not null check (code ~ '^[A-Za-z0-9_-]{1,40}$'),
  percent numeric(5,2) not null check (percent > 0 and percent <= 100),
  is_active boolean not null default true
);
create unique index discount_codes_business_code on public.discount_codes(business_id,lower(code));
alter table public.discount_codes enable row level security;
alter table public.discount_codes force row level security;
revoke all on public.discount_codes from public,anon,authenticated,service_role;
grant select on public.discount_codes to authenticated;
grant select,insert,update,delete on public.discount_codes to glazed_executor;

-- Only the private AFTER INSERT business trigger may seed without membership:
-- create_business inserts the business before selecting its context/owner.
create policy tenant_boundary on public.discount_codes as restrictive for all
to authenticated,glazed_executor
using (business_id=(select public._active_business_id())
       and (select public._has_business_membership(public._active_business_id())))
with check ((business_id=(select public._active_business_id())
             and (select public._has_business_membership(public._active_business_id())))
            or (current_user='glazed_executor' and pg_trigger_depth()=1));
create policy manager_list on public.discount_codes for select to authenticated
using ((select public.auth_role()) in ('owner','admin','manager'));
create policy executor_read on public.discount_codes for select to glazed_executor
using ((select public.auth_role()) in ('owner','admin','manager')
       or (is_active and (select public.auth_role())='cashier'));
create policy executor_manage on public.discount_codes for all to glazed_executor
using ((select public.auth_role()) in ('owner','admin','manager'))
with check ((select public.auth_role()) in ('owner','admin','manager'));
create policy business_seed on public.discount_codes for insert to glazed_executor
with check (pg_trigger_depth()=1);

insert into public.discount_codes(business_id,name,code,percent)
select b.id,d.name,d.code,d.percent from public.businesses b cross join
 (values ('Employee Discount','EMPGlazed',20),('Black Friday','BLKFRI25',25),
         ('National Donut Day','DonutDay10',10)) d(name,code,percent);

create function public._seed_business_discount_codes() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  insert into public.discount_codes(business_id,name,code,percent) values
    (new.id,'Employee Discount','EMPGlazed',20),
    (new.id,'Black Friday','BLKFRI25',25),
    (new.id,'National Donut Day','DonutDay10',10);
  return new;
end $$;
revoke all on function public._seed_business_discount_codes() from public,anon,authenticated,service_role;
create trigger seed_business_discount_codes after insert on public.businesses
for each row execute function public._seed_business_discount_codes();

create function public.save_discount_code(p_discount jsonb,p_id uuid default null) returns uuid
language plpgsql security definer set search_path=public as $$
declare v_name text; v_code text; v_percent numeric; v_active boolean; v_id uuid;
begin
  perform public._require_role('{}'::public.app_role[]);
  -- Require an actual manager membership even for a direct postgres caller.
  if coalesce(public.auth_role()::text,'') not in ('owner','admin','manager') then
    raise exception 'Only owners, admins and managers can manage discount codes.' using errcode='42501';
  end if;
  -- Pair with resolver's shared lock: a save cannot change the rate midway
  -- through complete_sale. Lock by tenant so renames share the same lock key.
  perform pg_advisory_xact_lock(hashtextextended('discount_codes:'||public._active_business_id()::text,0));
  if jsonb_typeof(p_discount) is distinct from 'object' then
    raise exception 'Enter a discount name, code and percent.' using errcode='22023';
  end if;
  v_name:=btrim(p_discount->>'name'); v_code:=btrim(p_discount->>'code');
  begin
    v_percent:=(p_discount->>'percent')::numeric;
    v_active:=coalesce((p_discount->>'is_active')::boolean,true);
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'Enter a valid percent and active status.' using errcode='22023';
  end;
  if v_name is null or length(v_name) not between 1 and 100
     or v_code is null or v_code !~ '^[A-Za-z0-9_-]{1,40}$'
     or v_percent is null or not (v_percent>0 and v_percent<=100)
     or v_percent<>round(v_percent,2) then
    raise exception 'Use a name of 1–100 characters, a code of 1–40 letters, numbers, underscores or hyphens, and a percent greater than 0 and at most 100 with up to two decimal places.' using errcode='22023';
  end if;
  if p_id is null then
    insert into public.discount_codes(name,code,percent,is_active)
    values(v_name,v_code,v_percent,v_active) returning id into v_id;
  else
    update public.discount_codes set name=v_name,code=v_code,percent=v_percent,is_active=v_active
    where id=p_id and business_id=public._active_business_id() returning id into v_id;
    if v_id is null then raise exception 'Discount code no longer exists. Refresh the list and try again.' using errcode='P0002'; end if;
  end if;
  -- Events use bigint entity IDs; the UUID belongs in the summary instead.
  perform public._emit_event('discount.saved','discount_code',null,null,null,
    'Discount code '||v_code||' saved ('||v_id::text||')');
  return v_id;
exception when unique_violation then
  raise exception 'This discount code already exists. Choose a different code.' using errcode='23505';
end $$;

create function public.resolve_discount_code(p_code text) returns jsonb
language plpgsql volatile security definer set search_path=public as $$
declare v public.discount_codes%rowtype;
begin
  perform public._require_role('{cashier}');
  if coalesce(public.auth_role()::text,'') not in ('owner','admin','manager','cashier') then
    raise exception 'Sign in with a cashier or manager account to apply discount codes.' using errcode='42501';
  end if;
  if p_code is null or btrim(p_code) !~ '^[A-Za-z0-9_-]{1,40}$' then
    raise exception 'Enter a valid discount code using letters, numbers, underscores or hyphens.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock_shared(hashtextextended('discount_codes:'||public._active_business_id()::text,0));
  select * into v from public.discount_codes
  where business_id=public._active_business_id() and lower(code)=lower(btrim(p_code)) and is_active;
  if not found then raise exception 'Code not recognized or inactive. Check the code and try again.' using errcode='22023'; end if;
  return jsonb_build_object('id',v.id,'code',v.code,'name',v.name,'percent',v.percent);
end $$;

create or replace function public._pos_code_discount(p_discount jsonb,p_lines jsonb) returns jsonb
language plpgsql volatile set search_path=public as $$
declare v jsonb;
begin
  if p_discount is null or not (p_discount ? 'code') then return p_discount; end if;
  v:=public.resolve_discount_code(p_discount->>'code');
  if p_discount ? 'type' or p_discount ? 'value' then
    begin
      if p_discount->>'type' is distinct from 'pct'
         or (p_discount->>'value')::numeric is distinct from (v->>'percent')::numeric then
        raise exception 'Discount code changed. Remove it and apply it again before taking payment.' using errcode='22023';
      end if;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Discount code changed. Remove it and apply it again before taking payment.' using errcode='22023';
    end;
  end if;
  if exists(select 1 from jsonb_array_elements(p_lines) e where coalesce((e->>'discount_pct')::numeric,0)<>0) then
    raise exception 'Remove manual discount overrides before applying a discount code.';
  end if;
  return jsonb_build_object('type','pct','value',v->'percent');
end $$;

revoke all on function public.save_discount_code(jsonb,uuid),public.resolve_discount_code(text),
  public._pos_code_discount(jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.save_discount_code(jsonb,uuid),public.resolve_discount_code(text) to authenticated;
-- ALTER OWNER also prevents a later SECURITY DEFINER change inheriting postgres.
grant create on schema public to glazed_executor;
alter function public._seed_business_discount_codes() owner to glazed_executor;
alter function public.save_discount_code(jsonb,uuid) owner to glazed_executor;
alter function public.resolve_discount_code(text) owner to glazed_executor;
alter function public._pos_code_discount(jsonb,jsonb) owner to glazed_executor;
revoke create on schema public from glazed_executor;
-- complete_sale's signature, body, grants and glazed_executor owner are preserved.
