alter table phase3.admin_access drop constraint admin_access_permissions_check;
alter table phase3.admin_access add constraint admin_access_permissions_check check (permissions <@ array[
  'stats.read','users.manage','agencies.read','rooms.read','operations.read','ids.manage',
  'room.moderate','room.appeals','support.appeals','app_bans.manage','agency.actions',
  'host_agency.open','reports.moderate','reports.read','recharge.manage','staff.manage',
  'banners.manage','catalog.manage','offers.manage','daily_rewards.read','tester_badges.manage',
  'games.manage','gift_prices.manage','gift_grants.manage'
]::text[]);

create table phase3.admin_vip_grants (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id),
  target_id uuid not null references auth.users(id),
  request_id uuid not null,
  tier integer not null check(tier between 1 and 12),
  days integer not null check(days in (7,15,30)),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id),
  unique(actor_id,request_id)
);
alter table phase3.admin_vip_grants enable row level security;
create index admin_vip_grants_target on phase3.admin_vip_grants(target_id) where revoked_at is null;

create function phase3.effective_vip(p_user uuid) returns table(tier integer,expires_at timestamptz)
language sql stable security definer set search_path='' as $$
  select a.tier,a.expires_at from (
    select v.tier,v.expires_at from public.vip_entitlements v where v.user_id=p_user
    union all
    select g.tier,g.expires_at from phase3.admin_vip_grants g where g.target_id=p_user and g.revoked_at is null
  ) a
  where a.expires_at is null or a.expires_at>now()
  order by a.tier desc,a.expires_at desc nulls first limit 1
$$;
revoke all on function phase3.effective_vip(uuid) from public,anon,authenticated;

create or replace function phase3.active_room_vip_tier(p_user uuid) returns integer
language sql stable security definer set search_path='' as $$
  select coalesce((select e.tier from phase3.effective_vip(p_user) e),0)
$$;

create function public.my_effective_vip() returns table(tier integer,expires_at timestamptz)
language sql stable security definer set search_path='' as $$
  select e.* from phase3.effective_vip(auth.uid()) e where public.otp_access_allowed()
$$;

create function public.admin_vip_grant(p_code text,p_tier integer,p_days integer,p_request_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare caller uuid:=phase3.actor(); target uuid; existing phase3.admin_vip_grants; result uuid;
begin
  if not phase3.admin_section_allowed('gift_grants.manage') then raise exception 'GRANT_FORBIDDEN' using errcode='42501'; end if;
  target:=phase3.resolve_account_display_id(p_code);
  if target is null then raise exception 'USER_NOT_FOUND'; end if;
  if p_request_id is null or p_tier is null or p_tier not between 1 and 12 or p_days is null or p_days not in (7,15,30) then
    raise exception 'GRANT_INVALID';
  end if;
  select * into existing from phase3.admin_vip_grants where actor_id=caller and request_id=p_request_id;
  if found then
    if (existing.target_id,existing.tier,existing.days) is distinct from (target,p_tier,p_days) then raise exception 'GRANT_CONFLICT'; end if;
    return existing.id;
  end if;
  insert into phase3.admin_vip_grants(actor_id,target_id,request_id,tier,days,expires_at)
  values(caller,target,p_request_id,p_tier,p_days,now()+make_interval(days=>p_days)) returning id into result;
  insert into public.security_audit(actor_id,action,details)
  values(caller,'admin_vip_gift_grant',jsonb_build_object('targetAccount',p_code,'grantId',result,'tier',p_tier,'days',p_days));
  return result;
end;
$$;

create function public.admin_vip_grant_revoke(p_grant uuid) returns void
language plpgsql security definer set search_path='' as $$
declare caller uuid:=phase3.actor();
begin
  if not phase3.admin_section_allowed('gift_grants.manage') then raise exception 'GRANT_FORBIDDEN' using errcode='42501'; end if;
  update phase3.admin_vip_grants set revoked_at=now(),revoked_by=caller
  where id=p_grant and revoked_at is null and expires_at>now();
  if found then
    insert into public.security_audit(actor_id,action,details)
    values(caller,'admin_vip_gift_revoke',jsonb_build_object('grantId',p_grant));
  end if;
end;
$$;

create function public.admin_vip_grants() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not phase3.admin_section_allowed('gift_grants.manage') then raise exception 'GRANT_FORBIDDEN' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from (
    select g.id,g.tier,g.days,g.created_at,g.expires_at,g.revoked_at,p.public_id,p.display_name,
      actor.display_name as actor_name,actor.public_id as actor_public_id
    from phase3.admin_vip_grants g left join public.profiles p on p.id=g.target_id
    left join public.profiles actor on actor.id=g.actor_id
    order by g.created_at desc limit 100
  ) a),'[]'::jsonb);
end;
$$;

revoke all on function public.my_effective_vip(),public.admin_vip_grant(text,integer,integer,uuid),
  public.admin_vip_grant_revoke(uuid),public.admin_vip_grants() from public,anon;
grant execute on function public.my_effective_vip(),public.admin_vip_grant(text,integer,integer,uuid),
  public.admin_vip_grant_revoke(uuid),public.admin_vip_grants() to authenticated;
