-- Run against a disposable migrated database. The fixtures roll back.
begin;

insert into public.businesses (id, name, slug) values
  ('5a000000-0000-4000-8000-000000000001', 'Supplier numbering A', 'supplier-numbering-a'),
  ('5a000000-0000-4000-8000-000000000002', 'Supplier numbering B', 'supplier-numbering-b');
insert into auth.users (id, email, raw_user_meta_data)
values ('5a000000-0000-4000-8000-000000000003', 'supplier-numbering@example.invalid', '{"registration_intent":"business"}');
insert into public.profiles (business_id, user_id, full_name, role) values
  ('5a000000-0000-4000-8000-000000000001', '5a000000-0000-4000-8000-000000000003', 'Supplier manager', 'manager'),
  ('5a000000-0000-4000-8000-000000000002', '5a000000-0000-4000-8000-000000000003', 'Supplier manager', 'manager');

select set_config('glazed.business_id', '5a000000-0000-4000-8000-000000000001', true);
insert into public.suppliers (code, name) values ('LEGACY', 'Legacy fixture'), ('SUP-00001', 'Occupied code');

select set_config('request.jwt.claim.sub', '5a000000-0000-4000-8000-000000000003', true);
set local role authenticated;
do $$
declare
  first_id bigint;
  actual_code text;
  actual_name text;
begin
  insert into public.suppliers (name) values ('Same supplier name') returning id, code into first_id, actual_code;
  if actual_code is distinct from 'SUP-00002' then raise exception 'Expected to skip occupied code, got %', actual_code; end if;

  insert into public.suppliers (name, code) values ('Same supplier name', 'MANUAL') returning code into actual_code;
  if actual_code is distinct from 'SUP-00003' then raise exception 'Old client code was not replaced, got %', actual_code; end if;

  update public.suppliers set name = 'Renamed', code = 'MANUAL' where id = first_id returning code, name into actual_code, actual_name;
  if actual_code is distinct from 'SUP-00002' or actual_name is distinct from 'Renamed' then raise exception 'Supplier edit failed to preserve its code'; end if;

  update public.suppliers set name = 'Legacy renamed', code = 'MANUAL' where code = 'LEGACY' returning code, name into actual_code, actual_name;
  if actual_code is distinct from 'LEGACY' or actual_name is distinct from 'Legacy renamed' then raise exception 'Legacy supplier edit failed to preserve its code'; end if;
end $$;

select set_config('glazed.business_id', '5a000000-0000-4000-8000-000000000002', true);
do $$
declare actual_code text;
begin
  insert into public.suppliers (name) values ('Same supplier name') returning code into actual_code;
  if actual_code is distinct from 'SUP-00001' then raise exception 'Business B did not receive its own numbering, got %', actual_code; end if;
  if exists (select 1 from public.suppliers where code = 'LEGACY') then raise exception 'Supplier visibility crossed businesses'; end if;
end $$;

reset role;
update public.doc_sequences set next_no = 99999
where business_id = public._active_business_id() and prefix = 'SUP';
set local role authenticated;
do $$
declare actual_code text;
begin
  insert into public.suppliers (name) values ('Five digits') returning code into actual_code;
  if actual_code is distinct from 'SUP-99999' then raise exception 'Expected a five-digit code, got %', actual_code; end if;
  insert into public.suppliers (name) values ('Six digits') returning code into actual_code;
  if actual_code is distinct from 'SUP-100000' then raise exception 'A six-digit code was truncated, got %', actual_code; end if;
end $$;

reset role;
update public.profiles set role = 'cashier' where user_id = '5a000000-0000-4000-8000-000000000003';
set local role authenticated;
do $$
begin
  insert into public.suppliers (name) values ('Unauthorized');
  raise exception 'Cashier created a supplier';
exception when insufficient_privilege then
  null;
end $$;

rollback;
