alter table phase3.admin_access drop constraint admin_access_permissions_check;
alter table phase3.admin_access add constraint admin_access_permissions_check check (permissions <@ array[
  'stats.read','users.manage','agencies.read','rooms.read','operations.read','ids.manage',
  'room.moderate','room.appeals','support.appeals','app_bans.manage','agency.actions',
  'host_agency.open','reports.moderate','reports.read','recharge.manage','staff.manage',
  'banners.manage','catalog.manage','offers.manage','daily_rewards.read','tester_badges.manage',
  'games.manage','gift_prices.manage'
]::text[]);

create table phase3.admin_gift_price_history (
  actor_id uuid not null references auth.users(id),
  request_id uuid not null,
  gift_id text not null,
  gift_name text not null,
  previous_price bigint not null,
  new_price bigint not null,
  created_at timestamptz not null default now(),
  primary key(actor_id,request_id)
);
alter table phase3.admin_gift_price_history enable row level security;

create function public.admin_read_gift_prices(p_before text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not phase3.admin_section_allowed('gift_prices.manage') then raise exception 'GIFT_PRICE_FORBIDDEN' using errcode='42501'; end if;
  return jsonb_build_object(
    'gifts',coalesce((select jsonb_agg(to_jsonb(g) order by g.id) from (
      select id,name,price,category_id,is_active,preview_url,icon
      from public.gift_catalog where p_before is null or id>p_before order by id limit 100
    ) g),'[]'::jsonb),
    'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at desc) from (
      select a.gift_id,a.gift_name,a.previous_price,a.new_price,a.created_at,p.display_name,p.public_id
      from phase3.admin_gift_price_history a left join public.profiles p on p.id=a.actor_id
      order by a.created_at desc limit 50
    ) h),'[]'::jsonb)
  );
end;
$$;

create function public.admin_set_gift_price(p_gift_id text,p_expected bigint,p_price bigint,p_request_id uuid)
returns bigint language plpgsql security definer set search_path='' as $$
declare actor uuid:=phase3.actor(); gift public.gift_catalog%rowtype;
  prior phase3.admin_gift_price_history%rowtype;
begin
  if not phase3.admin_section_allowed('gift_prices.manage') then raise exception 'GIFT_PRICE_FORBIDDEN' using errcode='42501'; end if;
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
  if gift.category_id='luck' and gift.is_active then raise exception 'GIFT_PRICE_LUCK_REQUIRES_FUNDING_VALIDATION'; end if;
  if gift.price=p_price then return p_price; end if;
  update public.gift_catalog set price=p_price where id=p_gift_id;
  insert into phase3.admin_gift_price_history(actor_id,request_id,gift_id,gift_name,previous_price,new_price)
  values(actor,p_request_id,gift.id,gift.name,gift.price,p_price);
  return p_price;
end;
$$;

revoke all on function public.admin_read_gift_prices(text),public.admin_set_gift_price(text,bigint,bigint,uuid) from public,anon;
grant execute on function public.admin_read_gift_prices(text),public.admin_set_gift_price(text,bigint,bigint,uuid) to authenticated;

do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
     and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='gift_catalog') then
    alter publication supabase_realtime add table public.gift_catalog;
  end if;
end;
$$;
