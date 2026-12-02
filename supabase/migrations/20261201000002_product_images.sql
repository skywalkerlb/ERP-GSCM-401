-- One customer-facing image per item, stored under its business/item path.
alter table public.items add column image_path text;
alter table public.items add constraint items_image_path_scope
  check (image_path is null or image_path = business_id::text || '/' || id::text || '/cover');

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function public.can_manage_product_image(p_object_name text)
returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  v_business uuid;
  v_item bigint;
begin
  if p_object_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[1-9][0-9]*/cover$' then
    return false;
  end if;
  v_business := split_part(p_object_name, '/', 1)::uuid;
  v_item := split_part(p_object_name, '/', 2)::bigint;
  -- Storage API requests do not carry the app's selected-business header.
  -- Set the validated path tenant for this transaction before checking RLS.
  perform set_config('glazed.business_id', v_business::text, true);
  if not public._has_business_membership(v_business) then return false; end if;
  return exists (
    select 1
    from public.items i
    join public.profiles p on p.business_id = i.business_id
    where i.id = v_item
      and i.business_id = v_business
      and p.user_id = auth.uid()
      and p.role in ('owner','admin','manager')
  );
end;
$$;
revoke all on function public.can_manage_product_image(text) from public, anon;
grant execute on function public.can_manage_product_image(text) to authenticated, service_role;

create policy product_images_manager_read on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and public.can_manage_product_image(name));
create policy product_images_manager_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and public.can_manage_product_image(name));
create policy product_images_manager_update on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and public.can_manage_product_image(name))
  with check (bucket_id = 'product-images' and public.can_manage_product_image(name));

create function public.get_customer_product_images()
returns table(item_id bigint, image_path text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public._has_business_membership(public._active_business_id()) then
    raise exception 'Sign in to view this shop.' using errcode = '42501';
  end if;
  return query
    select i.id, i.image_path
    from public.items i
    where i.business_id = public._active_business_id()
      and i.is_active and i.is_sellable
      and i.image_path is not null;
end;
$$;
revoke all on function public.get_customer_product_images() from public, anon;
grant execute on function public.get_customer_product_images() to authenticated, service_role;

create function public.set_item_product_image(p_item_id bigint, p_image_path text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_business uuid := public._active_business_id();
begin
  if coalesce(public.auth_role()::text, '') not in ('owner','admin','manager') then
    raise exception 'Only owners, admins and managers can manage product photos.' using errcode = '42501';
  end if;
  if p_image_path is not null and p_image_path <> (v_business::text || '/' || p_item_id::text || '/cover') then
    raise exception 'The product photo path does not match this item.' using errcode = '22023';
  end if;
  update public.items set image_path = p_image_path
  where id = p_item_id and business_id = v_business;
  if not found then raise exception 'Item not found in this business.' using errcode = 'P0002'; end if;
end;
$$;
revoke all on function public.set_item_product_image(bigint, text) from public, anon;
grant execute on function public.set_item_product_image(bigint, text) to authenticated, service_role;

-- Trusted RPCs run under the non-login, non-bypass tenant executor.
grant create on schema public to glazed_executor;
alter function public.can_manage_product_image(text) owner to glazed_executor;
alter function public.get_customer_product_images() owner to glazed_executor;
alter function public.set_item_product_image(bigint, text) owner to glazed_executor;
revoke create on schema public from glazed_executor;
