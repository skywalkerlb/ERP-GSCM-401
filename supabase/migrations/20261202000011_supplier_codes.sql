-- Supplier codes follow the document numbering format and are local to each business.
create function public._assign_supplier_code() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare
  -- PostgREST selects the caller's database role with SET ROLE. current_user
  -- inside this security definer is the function owner.
  is_app_request boolean := current_setting('role') = 'authenticated' or session_user = 'authenticated';
  supplier_number text;
begin
  if tg_op = 'UPDATE' then
    new.code := old.code;
    return new;
  end if;

  -- Trusted seed and verification scripts can still insert fixture codes.
  if not is_app_request and new.code is not null then
    return new;
  end if;

  -- Updating the counter locks this business's SUP row through the insert.
  -- Skip collisions with codes created before automatic numbering.
  loop
    insert into public.doc_sequences as counters (business_id, prefix, next_no)
    values (new.business_id, 'SUP', 2)
    on conflict (business_id, prefix) do update set next_no = counters.next_no + 1
    returning (next_no - 1)::text into supplier_number;

    new.code := 'SUP-' || lpad(supplier_number, greatest(5, length(supplier_number)), '0');
    exit when not exists (
      select 1 from public.suppliers s where s.business_id = new.business_id and s.code = new.code
    );
  end loop;

  return new;
end;
$$;

revoke all on function public._assign_supplier_code() from public, anon, authenticated, service_role;

create trigger supplier_assign_code
before insert or update of code on public.suppliers
for each row execute function public._assign_supplier_code();
