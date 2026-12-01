create function public.purchase_catalog_vip(p_tier integer,p_expected_price bigint,p_expected_days integer,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  buyer uuid := phase3.actor();
  item public.store_catalog%rowtype;
  entitlement public.vip_entitlements%rowtype;
  previous phase3.vip_action_requests%rowtype;
  payload jsonb;
  result jsonb;
  balance bigint;
  expiry timestamptz;
begin
  if not public.otp_access_allowed() then raise exception 'OTP_VERIFICATION_REQUIRED' using errcode='42501'; end if;
  if p_tier is null or p_tier not between 1 and 12 or p_request_id is null
     or coalesce(p_expected_price,0) <= 0 or coalesce(p_expected_days,0) <= 0 then
    raise exception 'VIP_INVALID_PURCHASE';
  end if;
  payload := jsonb_build_object('action','catalog_purchase','tier',p_tier,'price',p_expected_price,'days',p_expected_days);
  perform pg_advisory_xact_lock(hashtextextended(buyer::text,0));
  select * into previous from phase3.vip_action_requests where actor_id=buyer and request_id=p_request_id;
  if found then
    if previous.payload is distinct from payload then raise exception 'VIP_REQUEST_CONFLICT'; end if;
    return previous.result;
  end if;
  select * into item from public.store_catalog
  where id='vip'||p_tier::text and category='vip' and vip_level=p_tier and is_active and not is_reward
  for share;
  if not found or item.currency is distinct from 'gold'
     or coalesce(item.price,0)<=0 or coalesce(item.duration_days,0)<=0 then
    raise exception 'VIP_PRICE_UNAVAILABLE';
  end if;
  if item.price is distinct from p_expected_price or item.duration_days is distinct from p_expected_days then
    raise exception 'VIP_PRICE_CHANGED';
  end if;
  select coins into balance from public.wallets where user_id=buyer for update;
  if not found or balance<item.price then raise exception 'VIP_INSUFFICIENT_COINS'; end if;
  select * into entitlement from public.vip_entitlements where user_id=buyer for update;
  if found and (entitlement.expires_at is null or (entitlement.expires_at>now() and entitlement.tier>p_tier)) then
    raise exception 'VIP_EXISTING_ENTITLEMENT';
  end if;
  expiry := greatest(now(),entitlement.expires_at)+make_interval(days=>item.duration_days);
  update public.wallets set coins=coins-item.price,updated_at=now() where user_id=buyer returning coins into balance;
  insert into public.vip_entitlements(user_id,tier,expires_at,granted_by)
  values(buyer,p_tier,expiry,buyer)
  on conflict(user_id) do update set tier=excluded.tier,expires_at=excluded.expires_at,
    granted_by=excluded.granted_by,updated_at=now();
  insert into public.wallet_ledger(user_id,currency,amount_change,balance_after,operation_id,kind)
  values(buyer,'coins',-item.price,balance,p_request_id,'vip_purchase');
  result := jsonb_build_object('success',true,'tier',p_tier,'coins',balance,'expiresAt',expiry);
  insert into phase3.vip_action_requests(actor_id,request_id,payload,result) values(buyer,p_request_id,payload,result);
  return result;
end;
$$;
revoke all on function public.purchase_catalog_vip(integer,bigint,integer,uuid) from public,anon;
grant execute on function public.purchase_catalog_vip(integer,bigint,integer,uuid) to authenticated;
