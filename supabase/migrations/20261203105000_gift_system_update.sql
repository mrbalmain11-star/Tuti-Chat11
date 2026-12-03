alter table public.gift_catalog
  add column display_mode text not null default 'fullscreen'
    check (display_mode in ('chat', 'fullscreen', 'both')),
  add column sound_enabled boolean not null default true,
  add column audio_url text check (audio_url is null or audio_url ~ '^https://');

-- Snapshot the public presentation fields at delivery. Chat history remains
-- readable after the gift is edited or hidden.
alter table public.gift_events add column chat_presentation jsonb;

create function phase3.snapshot_gift_chat_presentation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.room_id is null then return new; end if;
  select jsonb_build_object(
    'giftName', g.name,
    'giftIcon', g.icon,
    'thumbnailUrl', g.preview_url,
    'displayMode', g.display_mode,
    'senderName', sender.display_name,
    'senderAvatar', sender.avatar_url,
    'receiverName', recipient.display_name
  ) into new.chat_presentation
  from public.gift_catalog g
  left join public.profiles sender on sender.id = new.sender_id
  left join public.profiles recipient on recipient.id = new.recipient_id
  where g.id = new.gift_id;
  return new;
end;
$$;

revoke all on function phase3.snapshot_gift_chat_presentation() from public, anon, authenticated;

create trigger snapshot_gift_chat_presentation
before insert on public.gift_events
for each row execute function phase3.snapshot_gift_chat_presentation();
alter table phase3.admin_access drop constraint admin_access_permissions_check;
alter table phase3.admin_access add constraint admin_access_permissions_check check (permissions <@ array[
  'stats.read','users.manage','agencies.read','rooms.read','operations.read','ids.manage',
  'room.moderate','room.appeals','support.appeals','app_bans.manage','agency.actions',
  'host_agency.open','reports.moderate','reports.read','recharge.manage','staff.manage',
  'banners.manage','catalog.manage','offers.manage','daily_rewards.read','tester_badges.manage',
  'games.manage','gift_prices.manage','gift_grants.manage',
  'gifts.add','gifts.edit','gifts.archive','gifts.restore','gifts.effects','gifts.audio','gifts.categories','gifts.audit'
]::text[]);

alter table public.gift_catalog
  add column archived_at timestamptz,
  add column archived_by uuid references auth.users(id),
  add column was_active_before_archive boolean,
  add column catalog_revision bigint not null default 0,
  add constraint gift_archived_inactive check (archived_at is null or not is_active);

create table phase3.gift_management_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users(id),
  actor_name text,
  actor_public_id bigint,
  subject_id text not null,
  action text not null,
  previous_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
alter table phase3.gift_management_audit enable row level security;

create function phase3.increment_gift_catalog_revision()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.catalog_revision := old.catalog_revision + 1;
  return new;
end;
$$;
create trigger increment_gift_catalog_revision
before update on public.gift_catalog for each row
execute function phase3.increment_gift_catalog_revision();

create function phase3.gift_admin_allowed(p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and coalesce(public.otp_access_allowed(),false)
    and coalesce(phase3.admin_section_allowed(p_permission),false)
$$;
revoke all on function phase3.gift_admin_allowed(text) from public, anon, authenticated;

create function public.can_upload_gift_resource(p_path text, p_type text, p_size bigint)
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
    when p_type in ('audio/mpeg','audio/ogg','audio/mp4') then
      p_size <= 8388608 and p_path ~ '^managed/[a-f0-9-]+/[a-f0-9-]+[.](mp3|ogg|m4a)$'
      and phase3.gift_admin_allowed('gifts.audio')
    else false end;
end;
$$;
revoke all on function public.can_upload_gift_resource(text,text,bigint) from public,anon;
grant execute on function public.can_upload_gift_resource(text,text,bigint) to authenticated;

create policy "Gift managers insert versioned gift resources"
on storage.objects for insert to authenticated with check (
  bucket_id = 'totichat-gifts' and public.can_upload_gift_resource(
    name, metadata->>'mimetype',
    case when metadata->>'size' ~ '^[0-9]{1,10}$' then (metadata->>'size')::bigint end
  )
);

create function phase3.check_gift_resource(p_url text,p_kind text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_url is null or exists (
    select 1 from storage.objects o
    where o.bucket_id='totichat-gifts'
      and p_url = 'https://rziaedugbdwefbefcxjt.supabase.co/storage/v1/object/public/totichat-gifts/' || o.name
      and case p_kind
        when 'thumbnail' then o.name ~* '[.](png|jpe?g|webp)$'
        when 'animation' then o.name ~* '[.](svga|mp4|webm)$'
        when 'audio' then o.name ~* '[.](mp3|ogg|m4a)$'
        else false end
  )
$$;
revoke all on function phase3.check_gift_resource(text,text) from public,anon,authenticated;

create function phase3.append_gift_audit(p_subject text,p_action text,p_previous jsonb,p_next jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into phase3.gift_management_audit(actor_id,actor_name,actor_public_id,subject_id,action,previous_data,new_data)
  values (auth.uid(),
    (select p.display_name from public.profiles p where p.id=auth.uid()),
    (select p.public_id from public.profiles p where p.id=auth.uid()),
    p_subject,p_action,p_previous,p_next)
$$;
revoke all on function phase3.append_gift_audit(text,text,jsonb,jsonb) from public,anon,authenticated;

create function public.admin_read_gift_management(p_after text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  allowed text[];
begin
  select array_agg(k) into allowed
  from unnest(array['gifts.add','gifts.edit','gifts.archive','gifts.restore','gifts.effects','gifts.audio','gifts.categories','gifts.audit']) k
  where phase3.gift_admin_allowed(k);
  if allowed is null then raise exception 'GIFT_MANAGEMENT_FORBIDDEN' using errcode='42501'; end if;
  return jsonb_build_object(
    'permissions',allowed,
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

create function public.admin_write_gift_management(p_action text,p_id text,p_revision bigint,p_data jsonb default '{}'::jsonb)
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
    or item.rarity is not null and item.rarity not in ('common','rare','epic','legendary')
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

create function public.admin_save_gift_category(p_id text,p_label text,p_order integer)
returns void language plpgsql security definer set search_path = '' as $$
declare before_data jsonb; after_data jsonb;
begin
  if not phase3.gift_admin_allowed('gifts.categories') then raise exception 'GIFT_CATEGORY_FORBIDDEN' using errcode='42501'; end if;
  if p_id is null or p_id !~ '^[a-z][a-z0-9_-]{0,59}$' or nullif(btrim(p_label),'') is null
    or length(p_label)>60 or p_order is null or p_order not between 0 and 100000 then raise exception 'INVALID_GIFT_CATEGORY'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gift-category:' || p_id,0));
  select to_jsonb(c) into before_data from public.gift_categories c where c.id=p_id;
  insert into public.gift_categories as c(id,label,sort_order,enabled) values(p_id,btrim(p_label),p_order,true)
  on conflict (id) do update set label=excluded.label,sort_order=excluded.sort_order returning to_jsonb(c) into after_data;
  perform phase3.append_gift_audit(p_id,'category',before_data,after_data);
end;
$$;

revoke all on function public.admin_read_gift_management(text), public.admin_write_gift_management(text,text,bigint,jsonb),
  public.admin_save_gift_category(text,text,integer) from public,anon;
grant execute on function public.admin_read_gift_management(text), public.admin_write_gift_management(text,text,bigint,jsonb),
  public.admin_save_gift_category(text,text,integer) to authenticated;

-- Only the revision is public to authenticated clients, including when catalog RLS
-- hides the row that was just archived.
create table public.gift_catalog_revision (
  singleton boolean primary key default true check (singleton),
  revision bigint not null default 0
);
insert into public.gift_catalog_revision default values;
alter table public.gift_catalog_revision enable row level security;
revoke all on public.gift_catalog_revision from public, anon, authenticated;
grant select on public.gift_catalog_revision to authenticated;
create policy "Verified users can read catalog revision" on public.gift_catalog_revision
  for select to authenticated using ((select public.otp_access_allowed()));
alter publication supabase_realtime add table public.gift_catalog_revision;

create function phase3.bump_gift_catalog_revision()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.gift_catalog_revision set revision=revision+1 where singleton;
  return null;
end;
$$;
revoke all on function phase3.bump_gift_catalog_revision() from public, anon, authenticated;
create trigger bump_gift_catalog_revision
after insert or update or delete on public.gift_catalog for each statement
execute function phase3.bump_gift_catalog_revision();
create trigger bump_gift_category_revision
after insert or update or delete on public.gift_categories for each statement
execute function phase3.bump_gift_catalog_revision();

-- The legacy SVGA writer could change prices and effects with a single
-- catalog permission. All Android admin writes use the scoped RPCs above.
revoke execute on function public.staging_admin_save_svga_gift(jsonb) from public, anon, authenticated;
alter table phase3.admin_gift_price_history
  add column actor_name text,
  add column actor_public_id bigint;

create or replace function public.admin_read_gift_prices(p_before text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not phase3.gift_admin_allowed('gift_prices.manage') then raise exception 'GIFT_PRICE_FORBIDDEN' using errcode='42501'; end if;
  return jsonb_build_object(
    'gifts',coalesce((select jsonb_agg(to_jsonb(g) order by g.id) from (
      select id,name,price,category_id,is_active,preview_url,icon,archived_at
      from public.gift_catalog where p_before is null or id>p_before order by id limit 100
    ) g),'[]'::jsonb),
    'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at desc) from (
      select a.gift_id,a.gift_name,a.previous_price,a.new_price,a.created_at,coalesce(a.actor_name,p.display_name) as display_name,
        coalesce(a.actor_public_id,p.public_id) as public_id
      from phase3.admin_gift_price_history a left join public.profiles p on p.id=a.actor_id
      order by a.created_at desc limit 50
    ) h),'[]'::jsonb)
  );
end;
$$;

create or replace function public.admin_set_gift_price(p_gift_id text,p_expected bigint,p_price bigint,p_request_id uuid)
returns bigint language plpgsql security definer set search_path='' as $$
declare actor uuid:=phase3.actor(); gift public.gift_catalog%rowtype;
  prior phase3.admin_gift_price_history%rowtype;
begin
  if not phase3.gift_admin_allowed('gift_prices.manage') then raise exception 'GIFT_PRICE_FORBIDDEN' using errcode='42501'; end if;
  if p_request_id is null or p_expected is null or p_price is null or p_price not between 1 and 2147483647 then
    raise exception 'GIFT_PRICE_INVALID';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
  select * into prior from phase3.admin_gift_price_history where actor_id=actor and request_id=p_request_id;
  if found then
    if (prior.gift_id,prior.previous_price,prior.new_price) is distinct from (p_gift_id,p_expected,p_price) then
      raise exception 'GIFT_PRICE_REQUEST_CONFLICT';
    end if;
    return prior.new_price;
  end if;
  select * into gift from public.gift_catalog where id=p_gift_id for update;
  if not found then raise exception 'GIFT_PRICE_NOT_FOUND'; end if;
  if gift.price is distinct from p_expected then raise exception 'GIFT_PRICE_CHANGED'; end if;
  -- Lucky rewards are non-redeemable points. Validate the maximum possible
  -- computed award with the current tiers and leave those tiers unchanged.
  if gift.diamond_source_type='LUCKY_GIFT' and p_price::numeric * 777 *
    greatest(1, coalesce((select max(multiplier)-1 from phase3.lucky_reward_tiers),1)) > 9007199254740991
    then raise exception 'GIFT_PRICE_LUCK_LIMIT_EXCEEDED'; end if;
  if gift.price=p_price then return p_price; end if;
  update public.gift_catalog set price=p_price where id=p_gift_id;
  insert into phase3.admin_gift_price_history(actor_id,request_id,gift_id,gift_name,previous_price,new_price,actor_name,actor_public_id)
  values(actor,p_request_id,gift.id,gift.name,gift.price,p_price,
    (select p.display_name from public.profiles p where p.id=actor),
    (select p.public_id from public.profiles p where p.id=actor));
  return p_price;
end;
$$;
