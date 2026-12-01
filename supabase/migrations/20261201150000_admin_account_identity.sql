-- Keep legacy special IDs while enforcing the new range for RPC grants.
lock table public.profiles, public.account_special_ids in share row exclusive mode;
alter table public.account_special_ids drop constraint account_special_ids_public_id_check;
alter table public.account_special_ids add constraint account_special_ids_public_id_check
  check (public_id ~ '^[1-9][0-9]{1,9}$');

create table phase3.account_display_id_registry (
  code text primary key,
  user_id uuid not null
);
insert into phase3.account_display_id_registry(code,user_id)
select public_id::text,id from public.profiles where public_id is not null
union all
select public_id,user_id from public.account_special_ids;

create function phase3.sync_account_display_id_registry() returns trigger
language plpgsql security definer set search_path='' as $$
declare old_code text; new_code text; new_user uuid;
begin
  if tg_op <> 'INSERT' then old_code := old.public_id::text; end if;
  if tg_op <> 'DELETE' then
    new_code := new.public_id::text;
    new_user := case when tg_table_name='profiles' then (to_jsonb(new)->>'id')::uuid
      else (to_jsonb(new)->>'user_id')::uuid end;
  end if;
  if old_code is distinct from new_code then
    if old_code is not null then delete from phase3.account_display_id_registry where code=old_code; end if;
    if new_code is not null then
      insert into phase3.account_display_id_registry(code,user_id) values(new_code,new_user);
    end if;
  end if;
  return null;
end;
$$;
revoke all on function phase3.sync_account_display_id_registry() from public,anon,authenticated;
create trigger sync_account_display_id_registry after insert or delete or update of public_id on public.profiles
for each row execute function phase3.sync_account_display_id_registry();
create trigger sync_account_display_id_registry after insert or delete or update of public_id on public.account_special_ids
for each row execute function phase3.sync_account_display_id_registry();

create function phase3.resolve_account_display_id(p_code text) returns uuid
language sql stable security definer set search_path='' as $$
  select user_id from phase3.account_display_id_registry where code=p_code
$$;
revoke all on function phase3.resolve_account_display_id(text) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION phase3.special_id_grant(p_target uuid, p_public_id text, p_reason text, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare caller uuid:=phase3.actor();note text:=btrim(coalesce(p_reason,''));
 old phase3.special_id_grant_requests%rowtype;
 current_code text;result jsonb;
begin if auth.role() is distinct from 'service_role' and not public.otp_access_allowed() then raise exception 'OTP_VERIFICATION_REQUIRED' using errcode='42501'; end if;
 if not phase3.admin_section_allowed('ids.manage') then raise exception 'Owner approval required' using errcode='42501';end if;
 if p_target is null or p_request_id is null or
   p_public_id is null or p_public_id !~ '^[1-9][0-9]{1,5}$' or
   char_length(note) not between 10 and 300 then
   raise exception 'Invalid unique account ID approval';
 end if;
 if not exists(select 1 from auth.users u join public.profiles p on p.id=u.id
   where u.id=p_target and u.deleted_at is null
   and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
   and (u.banned_until is null or u.banned_until<now())) then
   raise exception 'Verified account required' using errcode='42501';
 end if;
 select * into old from phase3.special_id_grant_requests r
 where r.actor_id=caller and r.request_id=p_request_id;
 if found then
  if old.target_id<>p_target or old.public_id<>p_public_id then
   raise exception 'Special ID idempotency conflict';
  end if;
  return old.result;
 end if;
 if (select count(*) from phase3.special_id_grant_requests r
   where r.actor_id=caller and r.created_at>now()-interval '1 minute')>=20
 then raise exception 'Special ID rate limit exceeded';end if;
 select public_id into current_code from public.account_special_ids where user_id=p_target;
 if found then
  raise exception 'Public ID already assigned and cannot be changed' using errcode='23505';
 end if;
 if exists(select 1 from public.account_special_ids where public_id=p_public_id) then
  raise exception 'Public ID already reserved' using errcode='23505';
 end if;
 insert into public.account_special_ids(user_id,public_id,granted_by,reason)
 values(p_target,p_public_id,caller,note);
 result:=jsonb_build_object('userId',p_target,'publicId',p_public_id,'success',true);
 insert into phase3.special_id_grant_requests(actor_id,request_id,target_id,public_id,result)
 values(caller,p_request_id,p_target,p_public_id,result);
 insert into public.security_audit(actor_id,action,details)values(caller,'special_public_id_grant',
  jsonb_build_object('targetId',p_target,'publicId',p_public_id,'requestId',p_request_id));
 return result;
end $function$
;
CREATE OR REPLACE FUNCTION public.owner_find_user_by_public_id(p_public_id integer)
 RETURNS TABLE(user_id uuid, display_name text, normal_id integer)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ select * from (select p.id,p.display_name,p.public_id from public.profiles p
 where p.id=phase3.resolve_account_display_id(p_public_id::text)
 and (select auth.uid()) is not null
 and phase3.admin_section_allowed('ids.manage')
 limit 1) otp_guarded where public.otp_access_allowed() $function$
;

create function public.admin_find_identity(p_code text,p_section text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if p_section is null or p_section not in ('staff.manage','ids.manage')
     or not public.otp_access_allowed()
     or not coalesce(phase3.admin_section_allowed(p_section),false) then
    raise exception 'ADMIN_LOOKUP_FORBIDDEN' using errcode='42501';
  end if;
  select jsonb_build_object('userId',p.id,'name',p.display_name,'normalId',p.public_id,
    'specialId',s.public_id,'avatarUrl',p.avatar_url) into result
  from public.profiles p left join public.account_special_ids s on s.user_id=p.id
  where p.id=phase3.resolve_account_display_id(p_code);
  return result;
end;
$$;
revoke all on function public.admin_find_identity(text,text) from public,anon;
grant execute on function public.admin_find_identity(text,text) to authenticated;

CREATE OR REPLACE FUNCTION public.owner_staff_by_user_id(p_user_id uuid, p_action text, p_role text DEFAULT NULL::text, p_permissions text[] DEFAULT NULL::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  caller uuid := phase3.actor();
  target uuid;
  normal_id integer;
  special_id text;
  avatar text;
  display_name text;
  access phase3.admin_access%rowtype;
begin
  if not phase3.is_owner() then raise exception 'OWNER_REQUIRED' using errcode='42501'; end if;
  if not public.otp_access_allowed() then raise exception 'OTP_VERIFICATION_REQUIRED' using errcode='42501'; end if;
  select p.id,p.display_name,p.public_id,s.public_id,p.avatar_url into target,display_name,normal_id,special_id,avatar
  from public.profiles p left join public.account_special_ids s on s.user_id=p.id where p.id=p_user_id;
  if target is null then raise exception 'USER_NOT_FOUND'; end if;
  if target=caller or exists(select 1 from phase3.system_authority s where s.main_partner_id=target)
    or exists(select 1 from phase3.admin_access a where a.user_id=target and a.role='owner')
    then raise exception 'PROTECTED_ACCOUNT' using errcode='42501'; end if;

  if p_action='lookup' then
    select * into access from phase3.admin_access where user_id=target;
    return jsonb_build_object('name',coalesce(display_name,'مستخدم'),'role',access.role,'userId',target,'normalId',normal_id,'specialId',special_id,'avatarUrl',avatar,
      'permissions',coalesce(to_jsonb(access.permissions),'[]'::jsonb));
  elsif p_action is distinct from 'save' then raise exception 'INVALID_STAFF_ACTION';
  end if;

  if p_role is null or p_role not in ('admin','super_admin','customer_service') or p_permissions is null
    or array_position(p_permissions,null) is not null
    or p_permissions && array['staff.manage','recharge.manage','operations.read']::text[]
    or ('app_bans.manage'=any(p_permissions) and p_role<>'super_admin')
    or (p_role='customer_service' and not (p_permissions <@ array['support.appeals']::text[]))
    then raise exception 'INVALID_ROLE_PERMISSIONS' using errcode='42501'; end if;
  if not exists(select 1 from auth.users u where u.id=target and u.deleted_at is null
    and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
    and (u.banned_until is null or u.banned_until<=now()))
    then raise exception 'ACTIVE_VERIFIED_ACCOUNT_REQUIRED'; end if;
  insert into phase3.admin_access(user_id,role,permissions,assigned_by)
  values(target,p_role,array(select distinct permission from unnest(p_permissions) as permission order by permission),caller)
  on conflict(user_id) do update set role=excluded.role,permissions=excluded.permissions,
    assigned_by=excluded.assigned_by,updated_at=now();
  insert into public.security_audit(actor_id,action,details)
  values(caller,'role_assignment',jsonb_build_object('user',target,'publicId',normal_id,'role',p_role,'permissions',p_permissions));
  return jsonb_build_object('id',normal_id,'role',p_role,'permissions',p_permissions);
end
$function$
;
revoke all on function public.owner_staff_by_user_id(uuid,text,text,text[]) from public,anon;
grant execute on function public.owner_staff_by_user_id(uuid,text,text,text[]) to authenticated;

create or replace function public.owner_staff_by_public_id(p_public_id integer,p_action text,
    p_role text default null,p_permissions text[] default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if not phase3.is_owner() then raise exception 'OWNER_REQUIRED' using errcode='42501'; end if;
  return public.owner_staff_by_user_id(phase3.resolve_account_display_id(p_public_id::text),p_action,p_role,p_permissions);
end;
$$;

create function public.admin_special_id_available(p_code text) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.otp_access_allowed() or not coalesce(phase3.admin_section_allowed('ids.manage'),false) then
    raise exception 'ADMIN_LOOKUP_FORBIDDEN' using errcode='42501';
  end if;
  return coalesce(p_code ~ '^[1-9][0-9]{1,5}$',false)
    and phase3.resolve_account_display_id(p_code) is null;
end;
$$;
revoke all on function public.admin_special_id_available(text) from public,anon;
grant execute on function public.admin_special_id_available(text) to authenticated;

create function public.admin_edit_special_id(p_target uuid,p_expected text,p_code text,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare caller uuid:=phase3.actor(); note text:=btrim(coalesce(p_reason,''));
begin
  if not public.otp_access_allowed() or not coalesce(phase3.admin_section_allowed('ids.manage'),false) then
    raise exception 'SPECIAL_ID_FORBIDDEN' using errcode='42501';
  end if;
  if p_expected is null or (p_code is not null and (p_code !~ '^[1-9][0-9]{1,5}$' or p_code=p_expected))
     or char_length(note) not between 10 and 300 then
    raise exception 'INVALID_SPECIAL_ID';
  end if;
  if p_code is null then
    delete from public.account_special_ids where user_id=p_target and public_id=p_expected;
  else
    update public.account_special_ids set public_id=p_code,granted_by=caller,reason=note
    where user_id=p_target and public_id=p_expected;
  end if;
  if not found then raise exception 'SPECIAL_ID_CHANGED'; end if;
  insert into public.security_audit(actor_id,action,details)
  values(caller,case when p_code is null then 'special_public_id_revoke' else 'special_public_id_change' end,
    jsonb_build_object('targetId',p_target,'previousPublicId',p_expected,'publicId',p_code,'reason',note));
end;
$$;
revoke all on function public.admin_edit_special_id(uuid,text,text,text) from public,anon;
grant execute on function public.admin_edit_special_id(uuid,text,text,text) to authenticated;


create function public.admin_set_special_identity(p_account_id integer,p_expected text,p_code text,p_reason text,p_request_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  if not coalesce(phase3.admin_section_allowed('ids.manage'),false) then
    raise exception 'SPECIAL_ID_FORBIDDEN' using errcode='42501';
  end if;
  select id into target from public.profiles where public_id=p_account_id;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  if p_expected is null then
    perform phase3.special_id_grant(target,p_code,p_reason,p_request_id);
  else
    perform public.admin_edit_special_id(target,p_expected,p_code,p_reason);
  end if;
end;
$$;
revoke all on function public.admin_set_special_identity(integer,text,text,text,uuid) from public,anon;
grant execute on function public.admin_set_special_identity(integer,text,text,text,uuid) to authenticated;
