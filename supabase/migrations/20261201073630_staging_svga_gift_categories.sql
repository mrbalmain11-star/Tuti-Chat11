create or replace function public.staging_admin_svga_catalog()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not phase3.admin_section_allowed('catalog.manage') then
    raise exception 'CATALOG_ACCESS_REQUIRED' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'gifts', coalesce((select jsonb_agg(to_jsonb(g) order by g.sort_order, g.name)
      from public.gift_catalog g where g.animation_url is not null), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(to_jsonb(c) order by c.sort_order)
      from public.gift_categories c where c.enabled), '[]'::jsonb),
    'relationship_types', coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'label',r.label) order by r.label)
      from public.cp_types r where r.enabled), '[]'::jsonb)
  );
end;
$$;

create or replace function public.staging_admin_save_svga_gift(p_gift jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  item public.gift_catalog%rowtype;
  bucket_url constant text := 'https://rziaedugbdwefbefcxjt.supabase.co/storage/v1/object/public/totichat-gifts/';
begin
  if not phase3.admin_section_allowed('catalog.manage') then
    raise exception 'CATALOG_ACCESS_REQUIRED' using errcode = '42501';
  end if;
  item := jsonb_populate_record(null::public.gift_catalog, p_gift);
  if item.id is null or item.id !~ '^svga-[a-z0-9-]{1,100}$'
    or nullif(btrim(item.name), '') is null or length(item.name) > 100
    or item.price is null or item.price not between 1 and 1000000000
    or item.sort_order is null or item.sort_order not between 0 and 100000
    or item.animation_url is null or not starts_with(item.animation_url, bucket_url)
    or item.animation_url !~* '[.]svga$'
    or item.preview_url is null or not starts_with(item.preview_url, bucket_url)
    or item.preview_url !~* '[.](png|jpe?g|webp)$'
    or not exists (select 1 from public.gift_categories c where c.id = item.category_id and c.enabled)
    or (item.category_id = 'cp' and not exists (
      select 1 from public.cp_types r where r.id = item.relationship_type_id and r.enabled
    ))
    or (item.category_id <> 'cp' and item.relationship_type_id is not null)
  then raise exception 'INVALID_GIFT'; end if;

  if not phase3.is_owner() then
    select g.commercial_rights_verified and g.animation_url = item.animation_url and g.preview_url = item.preview_url
      into item.commercial_rights_verified from public.gift_catalog g where g.id = item.id for update;
  end if;
  if coalesce(item.is_active, false) and (not coalesce(item.commercial_rights_verified, false) or item.price <= 1) then
    raise exception 'APPROVED_PRICE_AND_COMMERCIAL_RIGHTS_REQUIRED';
  end if;

  insert into public.gift_catalog as g (
    id, name, price, category_id, icon, preview_url, animation_url, sort_order,
    is_active, diamond_source_type, global_announcement_enabled, commercial_rights_verified, relationship_type_id
  ) values (
    item.id, btrim(item.name), item.price, item.category_id, '🎁', item.preview_url, item.animation_url, item.sort_order,
    coalesce(item.is_active,false), case when item.category_id = 'luck' then 'LUCKY_GIFT' else 'FIXED_GIFT' end,
    coalesce(item.global_announcement_enabled,false), coalesce(item.commercial_rights_verified,false), item.relationship_type_id
  ) on conflict (id) do update set
    name = excluded.name, price = excluded.price, category_id = excluded.category_id,
    preview_url = excluded.preview_url, animation_url = excluded.animation_url, sort_order = excluded.sort_order,
    is_active = excluded.is_active, diamond_source_type = excluded.diamond_source_type,
    relationship_type_id = excluded.relationship_type_id,
    global_announcement_enabled = excluded.global_announcement_enabled,
    commercial_rights_verified = excluded.commercial_rights_verified
  where g.animation_url is not null;
  if not found then raise exception 'GIFT_ID_ALREADY_IN_USE'; end if;
end;
$$;

