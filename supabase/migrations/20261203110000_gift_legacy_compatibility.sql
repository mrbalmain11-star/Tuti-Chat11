create or replace function public.admin_write_gift_management(p_action text,p_id text,p_revision bigint,p_data jsonb default '{}'::jsonb)
returns public.gift_catalog language plpgsql security definer set search_path = '' as $$
declare
  old_row public.gift_catalog;
  item public.gift_catalog;
  saved public.gift_catalog;
  creating boolean := p_action='add';
  before_data jsonb;
  allowed_keys text[] := array['name','preview_url','category_id','relationship_type_id','animation_url','audio_url',
    'sound_enabled','display_mode','rarity','sort_order','global_announcement_enabled','is_active','commercial_rights_verified'];
begin
  if p_action is null or p_action not in ('add','edit','archive','restore')
    or not phase3.gift_admin_allowed('gifts.' || p_action) then
    -- Media and category administrators can edit their delegated fields.
    if p_action is distinct from 'edit' or not (phase3.gift_admin_allowed('gifts.effects')
      or phase3.gift_admin_allowed('gifts.audio') or phase3.gift_admin_allowed('gifts.categories')) then
      raise exception 'GIFT_MANAGEMENT_FORBIDDEN' using errcode='42501';
    end if;
  end if;
  if p_id is null or length(p_id) > 150 or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'INVALID_GIFT'; end if;
  select * into old_row from public.gift_catalog where id=p_id for update;
  if creating then
    if found or p_id !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$' then raise exception 'GIFT_ID_ALREADY_IN_USE_OR_INVALID'; end if;
    allowed_keys := allowed_keys || array['price'];
    if jsonb_typeof(p_data->'price') is distinct from 'number' or (p_data->>'price') !~ '^[0-9]{1,10}$'
      or (p_data->>'price')::numeric not between 1 and 2147483647 then raise exception 'GIFT_PRICE_INVALID'; end if;
    item.id := p_id;
    item.catalog_revision := 0;
    item.category_id := 'gift';
    item.icon := '🎁';
    item.description := '';
    item.animation_type := 'sparkle';
    item.display_mode := 'fullscreen';
    item.sound_enabled := true;
    item.rarity := 'common';
    item.sort_order := 0;
    item.is_active := false;
    item.global_announcement_enabled := false;
    item.commercial_rights_verified := false;
    item.diamond_source_type := 'FIXED_GIFT';
  else
    if not found then raise exception 'GIFT_NOT_FOUND'; end if;
    if p_revision is distinct from old_row.catalog_revision then raise exception 'GIFT_REVISION_CHANGED'; end if;
    before_data := to_jsonb(old_row);
    item := old_row;
    if p_action='archive' and item.archived_at is null then
      update public.gift_catalog set archived_at=now(),archived_by=auth.uid(),was_active_before_archive=is_active,is_active=false
      where id=p_id returning * into saved;
    elsif p_action='restore' and item.archived_at is not null then
      update public.gift_catalog set archived_at=null,archived_by=null,
        is_active=coalesce(was_active_before_archive,false),was_active_before_archive=null where id=p_id returning * into saved;
    elsif p_action<>'edit' or item.archived_at is not null then
      raise exception 'GIFT_ARCHIVE_STATE_CHANGED';
    end if;
    if p_action in ('archive','restore') then
      perform phase3.append_gift_audit(p_id,p_action,before_data,to_jsonb(saved));
      return saved;
    end if;
  end if;
  if exists(select 1 from jsonb_object_keys(p_data) as k where not k=any(allowed_keys)) then raise exception 'INVALID_GIFT_FIELD'; end if;
  item := jsonb_populate_record(item,p_data);

  if not creating and (item.name,item.preview_url,item.rarity,item.sort_order,item.is_active,item.global_announcement_enabled)
    is distinct from (old_row.name,old_row.preview_url,old_row.rarity,old_row.sort_order,old_row.is_active,old_row.global_announcement_enabled)
    and not phase3.gift_admin_allowed('gifts.edit') then raise exception 'GIFT_EDIT_FORBIDDEN' using errcode='42501'; end if;
  if (item.animation_url,item.display_mode) is distinct from (old_row.animation_url,coalesce(old_row.display_mode,'fullscreen'))
    and not phase3.gift_admin_allowed('gifts.effects') then raise exception 'GIFT_EFFECT_FORBIDDEN' using errcode='42501'; end if;
  if (item.audio_url,item.sound_enabled) is distinct from (old_row.audio_url,coalesce(old_row.sound_enabled,true))
    and not phase3.gift_admin_allowed('gifts.audio') then raise exception 'GIFT_AUDIO_FORBIDDEN' using errcode='42501'; end if;
  if (item.category_id,item.relationship_type_id) is distinct from (coalesce(old_row.category_id,'gift'),old_row.relationship_type_id)
    and not phase3.gift_admin_allowed('gifts.categories') then raise exception 'GIFT_CATEGORY_FORBIDDEN' using errcode='42501'; end if;
  if (item.commercial_rights_verified is distinct from coalesce(old_row.commercial_rights_verified,false))
    and not coalesce(phase3.is_owner(),false) then raise exception 'GIFT_RIGHTS_OWNER_REQUIRED' using errcode='42501'; end if;
  if (item.animation_url,item.audio_url,item.preview_url) is distinct from (old_row.animation_url,old_row.audio_url,old_row.preview_url)
    and item.commercial_rights_verified and not coalesce(phase3.is_owner(),false) then
    raise exception 'GIFT_RIGHTS_OWNER_REQUIRED' using errcode='42501';
  end if;

  if nullif(btrim(item.name),'') is null or length(item.name)>100
    or item.display_mode is null or item.display_mode not in ('chat','fullscreen','both')
    or item.sort_order is not null and item.sort_order not between 0 and 100000
    or item.rarity is not null and item.rarity is distinct from old_row.rarity
      and item.rarity not in ('common','rare','epic','legendary','premium')
    or not exists(select 1 from public.gift_categories c where c.id=item.category_id)
    or (item.category_id='cp') is distinct from (item.relationship_type_id is not null)
    or item.relationship_type_id is not null and not exists(select 1 from public.cp_types c where c.id=item.relationship_type_id and c.enabled)
    or (item.preview_url is distinct from old_row.preview_url and not phase3.check_gift_resource(item.preview_url,'thumbnail'))
    or (item.animation_url is distinct from old_row.animation_url and not phase3.check_gift_resource(item.animation_url,'animation'))
    or (item.audio_url is distinct from old_row.audio_url and not phase3.check_gift_resource(item.audio_url,'audio'))
    or ((item.animation_url is not null or item.audio_url is not null) and item.is_active and not item.commercial_rights_verified)
    then raise exception 'INVALID_GIFT'; end if;

  if (item.category_id='luck') is distinct from coalesce(old_row.category_id='luck',false) then
    if not phase3.is_owner() or (item.category_id='luck' and
      ((select coalesce(sum(weight),0) from phase3.lucky_reward_tiers)<>10000
       or (item.is_active and not exists(select 1 from phase3.lucky_settings where singleton and enabled)))) then
      raise exception 'GIFT_LUCK_CONFIGURATION_REQUIRED';
    end if;
    item.diamond_source_type := case when item.category_id='luck' then 'LUCKY_GIFT' else 'FIXED_GIFT' end;
  end if;

  if creating then
    item.name := btrim(item.name);
    insert into public.gift_catalog select item.* returning * into saved;
  else
    update public.gift_catalog set name=btrim(item.name),preview_url=item.preview_url,
      category_id=item.category_id,relationship_type_id=item.relationship_type_id,animation_url=item.animation_url,
      diamond_source_type=item.diamond_source_type,
      audio_url=item.audio_url,sound_enabled=item.sound_enabled,display_mode=item.display_mode,
      rarity=item.rarity,sort_order=item.sort_order,global_announcement_enabled=item.global_announcement_enabled,
      is_active=item.is_active,commercial_rights_verified=item.commercial_rights_verified
    where id=p_id returning * into saved;
  end if;
  perform phase3.append_gift_audit(p_id,p_action,before_data,to_jsonb(saved));
  return saved;
end;
$$;

-- The two original small gifts have no hosted animation or cinematic renderer.
-- Keep all hosted, cinematic and premium gifts on their existing display mode.
update public.gift_catalog set display_mode='chat'
where id in ('g1','g2') and category_id='gift' and animation_url is null
  and catalog_revision=0 and display_mode='fullscreen' and archived_at is null;
