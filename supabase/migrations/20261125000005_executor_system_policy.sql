-- Inheriting authenticated makes its restrictive policy apply to the executor.
-- Preserve the existing system-session exception while keeping every row scoped
-- to the active business; browser roles must still have membership.
do $$ declare r record; begin
  for r in select schemaname, tablename from pg_policies
    where schemaname = 'public' and policyname = 'tenant_boundary' loop
    execute format('alter policy tenant_boundary on %I.%I using (business_id = (select public._active_business_id()) and ((select public._is_system()) or (select public._has_business_membership(public._active_business_id())))) with check (business_id = (select public._active_business_id()) and ((select public._is_system()) or (select public._has_business_membership(public._active_business_id()))))', r.schemaname, r.tablename);
  end loop;
end $$;
