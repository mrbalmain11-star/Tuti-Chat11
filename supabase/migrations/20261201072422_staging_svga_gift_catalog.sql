alter table public.gift_catalog
  add column if not exists animation_url text,
  add column if not exists sort_order integer,
  add column if not exists commercial_rights_verified boolean not null default false;

alter table public.gift_catalog add constraint gift_catalog_svga_rights
  check (animation_url is null or not is_active or commercial_rights_verified);

with assets(slug, label, thumbnail, animation, position) as (values
  ('aladdin', 'علاء الدين', 'Aladdin.png', 'Aladdin.svga', 1),
  ('barbie-dreamtopia', 'باربي دريمتوبيا', 'Barbie%20Dreamtopia.png', 'Barbie%20Dreamtopia.svga', 2),
  ('barbie', 'باربي', 'Barbie.png', 'Barbie.svga', 3),
  ('burj-al-arab', 'برج العرب', 'Burj%20Al%20Arab.png', 'Burj%20Al%20Arab.svga', 4),
  ('carousel', 'كاروسيل الزمردية', 'Carousel.png', 'Carousel.svga', 5),
  ('cyberpunk-yacht', 'يخت سايبربانك', 'Cyberpunk%20Yacht.png', 'Cyberpunk%20Yacht.svga', 6),
  ('futuristic-anime', 'أنمي المستقبل', 'Futuristic%20Anime.png', 'Futuristic%20Anime.svga', 7),
  ('gift-15-005', 'فتاة الشاطئ', 'gift%2015_068.png', 'gift%2015_005.svga', 8),
  ('gift-16-005', 'راقصة الأعماق', 'gift%2016_089.png', 'gift%2016_005.svga', 9),
  ('gift-17-005', 'رقصة تحت الكرز', 'gift%2017_056.png', 'gift%2017_005.svga', 10),
  ('gift-19-005', 'طائرة المدينة الملونة', 'gift%2019_050.png', 'gift%2019_005.svga', 11),
  ('gift-20-005', 'قصر الغروب', 'gift%2020_059.png', 'gift%2020_005.svga', 12),
  ('gift-21-005', 'سيف السماء', 'gift%2021_078.png', 'gift%2021_005.svga', 13),
  ('gift-22-005', 'أميرة النجوم', 'gift%2022_088.png', 'gift%2022_005.svga', 14),
  ('gift-23-005', 'محارب النيون', 'gift%2023_099.png', 'gift%2023_005.svga', 15),
  ('gift-24-005', 'مغنية النيون', 'gift%2024_087.png', 'gift%2024_005.svga', 16),
  ('gift-25-005', 'لؤلؤة الأعماق', 'gift%2025_072.png', 'gift%2025_005.svga', 17),
  ('gift-26-000', 'رحلة على الخروف', 'gift%2026_145.png', 'gift%2026_000.svga', 18),
  ('gift-27-000', 'فارسة الرياح', 'gift%2027_143.png', 'gift%2027_000.svga', 19),
  ('gift-28-000', 'راقصة الذهب', 'gift%2028_083.png', 'gift%2028_000.svga', 20),
  ('gift-30-000', 'الملك ذو الصولجان', 'gift%2030_073.png', 'gift%2030_000.svga', 21),
  ('gitf-29-000', 'ساحرة الفلك', 'gitf%2029_072.png', 'gitf%2029_000.svga', 22),
  ('golden-king', 'الملك الذهبي', 'Golden%20King.png', 'Golden%20King.svga', 23),
  ('ice-princess', 'أميرة الجليد', 'Ice%20Princess.png', 'Ice%20Princess.svga', 24),
  ('kayle', 'كايل', 'Kayle.png', 'Kayle.svga', 25),
  ('magic-crystal', 'البلورة السحرية', 'Magic%20Crystal.png', 'Magic%20Crystal.svga', 26),
  ('miraculous-ladybug', 'الدعسوقة الخارقة', 'Miraculous%20Ladybug.png', 'Miraculous%20Ladybug.svga', 27),
  ('moonlight-whale', 'حوت ضوء القمر', 'Moonlight%20Whale.png', 'Moonlight%20Whale.svga', 28),
  ('phoenix', 'العنقاء', 'Phoenix.png', 'Phoenix.svga', 29),
  ('pink-heart-ufo', 'صحن القلب الوردي', 'Pink%20Heart%20UFO.png', 'Pink%20Heart%20UFO.svga', 30),
  ('starlight-romance', 'غرام النجوم', 'Starlight%20Romance.png', 'Starlight%20Romance.svga', 31)
)
insert into public.gift_catalog (
  id, name, price, is_active, category_id, icon, preview_url, animation_url,
  sort_order, diamond_source_type
)
select 'svga-' || slug, label, 1, false, 'gift', '🎁',
  'https://rziaedugbdwefbefcxjt.supabase.co/storage/v1/object/public/totichat-gifts/' || thumbnail,
  'https://rziaedugbdwefbefcxjt.supabase.co/storage/v1/object/public/totichat-gifts/' || animation,
  position, 'FIXED_GIFT'
from assets
on conflict (id) do nothing;

create function public.staging_admin_svga_catalog()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not phase3.admin_section_allowed('catalog.manage') then
    raise exception 'CATALOG_ACCESS_REQUIRED' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'gifts', coalesce((select jsonb_agg(to_jsonb(g) order by g.sort_order, g.name)
      from public.gift_catalog g where g.animation_url is not null), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(to_jsonb(c) order by c.sort_order)
      from public.gift_categories c where c.enabled and c.id <> 'cp'), '[]'::jsonb)
  );
end;
$$;

create function public.staging_admin_save_svga_gift(p_gift jsonb)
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
    or not exists (select 1 from public.gift_categories c where c.id = item.category_id and c.enabled and c.id <> 'cp')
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
    is_active, diamond_source_type, global_announcement_enabled, commercial_rights_verified
  ) values (
    item.id, btrim(item.name), item.price, item.category_id, '🎁', item.preview_url, item.animation_url, item.sort_order,
    coalesce(item.is_active,false), case when item.category_id = 'luck' then 'LUCKY_GIFT' else 'FIXED_GIFT' end,
    coalesce(item.global_announcement_enabled,false), coalesce(item.commercial_rights_verified,false)
  ) on conflict (id) do update set
    name = excluded.name, price = excluded.price, category_id = excluded.category_id,
    preview_url = excluded.preview_url, animation_url = excluded.animation_url, sort_order = excluded.sort_order,
    is_active = excluded.is_active, diamond_source_type = excluded.diamond_source_type,
    global_announcement_enabled = excluded.global_announcement_enabled,
    commercial_rights_verified = excluded.commercial_rights_verified
  where g.animation_url is not null;
  if not found then raise exception 'GIFT_ID_ALREADY_IN_USE'; end if;
end;
$$;

revoke all on function public.staging_admin_svga_catalog() from public, anon;
revoke all on function public.staging_admin_save_svga_gift(jsonb) from public, anon;
grant execute on function public.staging_admin_svga_catalog() to authenticated;
grant execute on function public.staging_admin_save_svga_gift(jsonb) to authenticated;
