-- PostgREST uses read-only transactions for STABLE RPCs. The existing
-- administrative permission check locks the system authority row.
alter function public.admin_read_gift_prices(text) volatile;
alter table public.gift_catalog add column is_draft boolean not null default false,
  add column created_at timestamptz, add column updated_at timestamptz,
  add constraint gift_drafts_inactive check (not is_draft or not is_active);

create function phase3.timestamp_gift_catalog() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='INSERT' then new.created_at:=now(); end if;
  new.updated_at:=now();
  if new.is_active then new.is_draft:=false; end if;
  return new;
end;
$$;
create trigger timestamp_gift_catalog before insert or update on public.gift_catalog
for each row execute function phase3.timestamp_gift_catalog();

create or replace function public.admin_read_gift_management(p_after text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  allowed text[];
begin
  select array_agg(k) into allowed
  from unnest(array['gift_prices.manage','gifts.add','gifts.edit','gifts.archive','gifts.restore','gifts.effects','gifts.audio','gifts.categories','gifts.audit']) k
  where phase3.gift_admin_allowed(k);
  if allowed is null then raise exception 'GIFT_MANAGEMENT_FORBIDDEN' using errcode='42501'; end if;
  return jsonb_build_object(
    'permissions',allowed,
    'assets',case when p_after is null then (select coalesce(jsonb_agg(name order by name),'[]') from storage.objects where bucket_id='totichat-gifts') else '[]'::jsonb end,
    'gifts',coalesce((select jsonb_agg(to_jsonb(g) order by g.id) from (
      select * from public.gift_catalog where p_after is null or id > p_after order by id limit 100
    ) g),'[]'::jsonb),
    'categories',coalesce((select jsonb_agg(to_jsonb(c) order by c.sort_order,c.id) from public.gift_categories c),'[]'::jsonb),
    'relationshipTypes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'label',c.label)) from public.cp_types c where c.enabled),'[]'::jsonb),
    'audit',case when p_after is null and 'gifts.audit'=any(allowed) then
      coalesce((select jsonb_agg(to_jsonb(a)-'actor_id' order by a.id desc) from
        (select * from phase3.gift_management_audit order by id desc limit 50) a),'[]'::jsonb)
      else '[]'::jsonb end
  );
end;
$$;
create or replace function public.can_upload_gift_resource(p_path text, p_type text, p_size bigint)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if p_path is null or p_type is null or p_size is null or p_size < 1 or not starts_with(p_path, 'managed/' || auth.uid()::text || '/') then return false; end if;
  return case
    when p_type in ('image/png','image/jpeg','image/webp') then
      p_size <= 5242880 and p_path ~ '^managed/[a-f0-9-]+/[a-f0-9-]+[.](png|jpg|jpeg|webp)$'
      and (phase3.gift_admin_allowed('gifts.add') or phase3.gift_admin_allowed('gifts.edit'))
    when p_type in ('application/octet-stream','video/mp4','video/webm') then
      p_size <= 25165824 and p_path ~ '^managed/[a-f0-9-]+/[a-f0-9-]+[.](svga|mp4|webm)$'
      and phase3.gift_admin_allowed('gifts.effects')
    when p_type in ('audio/mpeg','audio/ogg','audio/mp4','audio/aac') then
      p_size <= 8388608 and p_path ~ '^managed/[a-f0-9-]+/[a-f0-9-]+[.](mp3|ogg|m4a|aac)$'
      and phase3.gift_admin_allowed('gifts.audio')
    else false end;
end;
$$;
create or replace function phase3.check_gift_resource(p_url text,p_kind text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_url is null or exists (
    select 1 from storage.objects o
    where o.bucket_id='totichat-gifts'
      and p_url = 'https://rziaedugbdwefbefcxjt.supabase.co/storage/v1/object/public/totichat-gifts/' || o.name
      and case p_kind
        when 'thumbnail' then o.name ~* '[.](png|jpe?g|webp)$'
        when 'animation' then o.name ~* '[.](svga|mp4|webm)$'
        when 'audio' then o.name ~* '[.](mp3|ogg|m4a|aac)$'
        else false end
  )
$$;
create or replace function public.admin_write_gift_management(p_action text,p_id text,p_revision bigint,p_data jsonb default '{}'::jsonb)
returns public.gift_catalog language plpgsql security definer set search_path = '' as $$
declare
  old_row public.gift_catalog;
  item public.gift_catalog;
  saved public.gift_catalog;
  creating boolean := p_action='add';
  before_data jsonb;
  allowed_keys text[] := array['is_draft','description','name','preview_url','category_id','relationship_type_id','animation_url','audio_url',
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
    item.is_draft := false;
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

  if not creating and (item.is_draft,item.description,item.name,item.preview_url,item.rarity,item.sort_order,item.is_active,item.global_announcement_enabled)
    is distinct from (old_row.is_draft,old_row.description,old_row.name,old_row.preview_url,old_row.rarity,old_row.sort_order,old_row.is_active,old_row.global_announcement_enabled)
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

  if length(item.description)>2000 or nullif(btrim(item.name),'') is null or length(item.name)>100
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
    update public.gift_catalog set is_draft=item.is_draft,description=item.description,name=btrim(item.name),preview_url=item.preview_url,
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

-- A batch succeeds or rolls back as one unit. Prices use the financial RPC.
create function public.admin_apply_gift_changes(p_items jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
  op jsonb;
  fields jsonb;
  prior public.gift_catalog;
  saved public.gift_catalog;
  action text;
begin
  perform phase3.actor();
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 500 then
    raise exception 'INVALID_GIFT_BATCH';
  end if;
  for op in select value from jsonb_array_elements(p_items) order by value->>'id' loop
    action:=op->>'action';
    fields:=coalesce(op->'fields','{}');
    select * into prior from public.gift_catalog where id=op->>'id' for update;
    if action<>'add' and (prior.id is null or prior.catalog_revision is distinct from (op->>'revision')::bigint) then
      raise exception 'GIFT_REVISION_CHANGED';
    end if;
    if action='purge' then
      if not phase3.is_owner() or prior.archived_at is null or op->>'confirmation' is distinct from prior.id then
        raise exception 'GIFT_PURGE_FORBIDDEN';
      end if;
      delete from public.gift_catalog where id=prior.id;
      perform phase3.append_gift_audit(prior.id,'purge',to_jsonb(prior),null);
    elsif action='edit' then
      if prior.archived_at is not null then raise exception 'GIFT_ARCHIVED'; end if;
      if fields-'price'<>'{}' then
        perform public.admin_write_gift_management(action,prior.id,prior.catalog_revision,fields-'price');
      end if;
      if fields ? 'price' then
        perform public.admin_set_gift_price(prior.id,prior.price,(fields->>'price')::bigint,gen_random_uuid());
        select * into saved from public.gift_catalog where id=prior.id;
        perform phase3.append_gift_audit(prior.id,'price',to_jsonb(prior),to_jsonb(saved));
      end if;
      if fields='{}' then raise exception 'EMPTY_GIFT_CHANGE'; end if;
    else
      perform public.admin_write_gift_management(action,op->>'id',(op->>'revision')::bigint,fields);
    end if;
  end loop;
end;
$$;
revoke all on function public.admin_apply_gift_changes(jsonb) from public,anon;
grant execute on function public.admin_apply_gift_changes(jsonb) to authenticated;
notify pgrst,'reload schema';
