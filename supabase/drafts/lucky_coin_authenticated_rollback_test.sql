-- Verified integration test; only synthetic identities inside rolled-back transaction. Not a deployable migration.
-- REVIEW ONLY. Do not move into the automatic migration directory yet.
-- Existing live gift service remains noncash until policy/odds, funding, and integration tests are approved.
begin;
set local lock_timeout='1000ms';
set local statement_timeout='10000ms';
create table phase3.lucky_coin_release (
 singleton boolean primary key default true check(singleton),
 approved boolean not null default false
);
insert into phase3.lucky_coin_release(singleton,approved) values(true,false);
create function phase3.valid_lucky_coin_weights(w integer[]) returns boolean
 language sql immutable set search_path='' as $$
 select coalesce(array_ndims(w)=1 and array_lower(w,1)=1 and cardinality(w)=11
  and not exists(select 1 from unnest(w) a where a is null or a<0 or a>10000)
  and (select sum(a) from unnest(w) a)=10000,true and false)
 $$;
create table phase3.lucky_coin_rules (
 gift_id text primary key references public.gift_catalog(id),
 version integer not null check(version>0),
 weights integer[] not null check(phase3.valid_lucky_coin_weights(weights))
);
create table phase3.lucky_coin_settlements (
 gift_event_id uuid primary key references public.gift_events(id),
 payout_operation_id uuid unique not null references public.financial_operations(id),
 rules_version integer not null,
 multiplier integer not null check(multiplier between 0 and 10),
 cost bigint not null check(cost>0),
 reward bigint not null check(reward>=0 and reward::numeric=cost::numeric*multiplier),
 result jsonb not null,
 created_at timestamptz not null default now()
);
alter table phase3.lucky_coin_release enable row level security;
alter table phase3.lucky_coin_rules enable row level security;
alter table phase3.lucky_coin_settlements enable row level security;
revoke all on phase3.lucky_coin_release,phase3.lucky_coin_rules,phase3.lucky_coin_settlements from public,anon,authenticated;
revoke all on function phase3.valid_lucky_coin_weights(integer[]) from public,anon,authenticated;

-- Separate payout operation preserves the existing gift's exactly-two-leg audit.
create function phase3.settle_lucky_coin_gift(p_event uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 g public.gift_events%rowtype;
 r phase3.lucky_coin_rules%rowtype;
 v toti_games.treasury%rowtype;
 old_result jsonb;
 op uuid;
 roll integer;
 multiplier integer;
 upper_edge integer:=0;
 reward bigint;
 final_balance bigint;
 answer jsonb;
begin
 if auth.uid() is null or not public.otp_access_allowed() then raise exception 'Authentication required'; end if;
 if not exists(select 1 from phase3.lucky_coin_release where singleton and approved) then raise exception 'LUCKY_COIN_NOT_APPROVED'; end if;
 select * into strict g from public.gift_events where id=p_event;
 if g.sender_id<>auth.uid() or g.diamond_source_type<>'LUCKY_GIFT' then raise exception 'LUCKY_GIFT_ACTOR_MISMATCH'; end if;
 if not exists(select 1 from public.wallet_ledger where transaction_id=g.id and user_id=g.sender_id and currency='coins' and kind='gift_sent' and amount_change=-g.amount) then raise exception 'LUCKY_UNVERIFIED_GIFT'; end if;
 select * into strict r from phase3.lucky_coin_rules where gift_id=g.gift_id for share;
 select * into strict v from toti_games.treasury where singleton for update;
 select result into old_result from phase3.lucky_coin_settlements where gift_event_id=g.id;
 if found then return old_result; end if;
 -- The wrapper locks the treasury before the gift wallets, preserving the games lock order.
 roll:=toti_games.random_below(10000);
 for i in 1..11 loop
   upper_edge:=upper_edge+r.weights[i];
   if roll<upper_edge then multiplier:=i-1; exit; end if;
 end loop;
 if multiplier is null or g.amount::numeric*multiplier>9007199254740991 then raise exception 'LUCKY_INVALID_RESULT'; end if;
 reward:=g.amount*multiplier;
 if v.coins::numeric+g.amount>9007199254740991 or v.coins::numeric+g.amount-reward<v.reserved then raise exception 'LUCKY_POOL_CAPACITY'; end if;
 insert into public.financial_operations(actor_id,request_id,operation,payload,status)
 values(g.sender_id,gen_random_uuid(),'lucky_coin_reward',jsonb_build_object('giftEventId',g.id,'rulesVersion',r.version,'cost',g.amount),'completed') returning id into op;
 update toti_games.treasury set coins=coins+g.amount where singleton returning * into v;
 insert into toti_games.ledger(operation_id,kind,delta,balance_after) values(op,'stake',g.amount,v.coins);
 if reward>0 then
  update public.wallets set coins=coins+reward,updated_at=now() where user_id=g.sender_id and coins<=9007199254740991-reward returning coins into final_balance;
  if not found then raise exception 'LUCKY_CREDIT_FAILED'; end if;
  update toti_games.treasury set coins=coins-reward where singleton returning * into v;
  insert into toti_games.ledger(operation_id,kind,delta,balance_after) values(op,'payout',-reward,v.coins);
  insert into public.wallet_ledger(user_id,currency,amount_change,balance_after,operation_id,kind,transaction_id)
  values(g.sender_id,'coins',reward,final_balance,gen_random_uuid(),'transfer_received',op);
 else
  select coins into strict final_balance from public.wallets where user_id=g.sender_id;
 end if;
 answer:=jsonb_build_object('currency','COINS','multiplier',multiplier,'baseCoins',g.amount,'rewardCoins',reward,'balance',final_balance,'rulesVersion',r.version,'eventId',g.id);
 insert into phase3.lucky_coin_settlements(gift_event_id,payout_operation_id,rules_version,multiplier,cost,reward,result)
 values(g.id,op,r.version,multiplier,g.amount,reward,answer);
 update public.financial_operations set result=answer where id=op;
 return answer;
end $$;
revoke all on function phase3.settle_lucky_coin_gift(uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION phase3.draw_verified_lucky_award()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg phase3.lucky_settings%rowtype;
 total_weight integer; roll integer; bytes bytea;
 choice record; points bigint; low bigint;
begin
 if new.diamond_source_type<>'LUCKY_GIFT' then return new;end if;
 if exists(select 1 from phase3.lucky_coin_release where singleton and approved) then return new; end if;
 if auth.uid() is distinct from new.sender_id then raise exception 'Lucky gift actor mismatch' using errcode='42501';end if;
 -- Prevent concurrent draws from bypassing per-recipient daily caps.
 perform pg_advisory_xact_lock(hashtextextended('lucky:'||new.recipient_id::text,0));
 select * into cfg from phase3.lucky_settings where singleton for share;
 if not found or not cfg.enabled then raise exception 'Lucky rewards are not enabled' using errcode='42501';end if;
 select coalesce(sum(t.weight),0)::integer into total_weight
 from phase3.lucky_reward_tiers t
 where t.max_daily_wins is null or
 (select count(*) from phase3.lucky_awards a where a.recipient_id=new.recipient_id and
    a.reward_tier=t.tier and a.created_at>=(now() at time zone 'Asia/Baghdad')::date at time zone 'Asia/Baghdad')<t.max_daily_wins;
 if total_weight<1 then raise exception 'Lucky daily limits reached';end if;
 -- CSPRNG from gen_random_uuid(), rejection sampling avoids modulo bias.
 loop
  bytes:=decode(substr(replace(gen_random_uuid()::text,'-',''),1,8),'hex');
  low:=(get_byte(bytes,0)::bigint*16777216+
    get_byte(bytes,1)::bigint*65536+get_byte(bytes,2)::bigint*256+get_byte(bytes,3)::bigint);
  exit when low < (4294967296::bigint - (4294967296::bigint % total_weight));
 end loop;
 roll:=(low % total_weight)::integer;
 select t.tier,t.weight,t.multiplier into choice from (
   select z.tier,z.weight,z.multiplier,
    sum(z.weight) over(order by z.sort_order,z.tier) edge
   from phase3.lucky_reward_tiers z
   where z.max_daily_wins is null or
      (select count(*) from phase3.lucky_awards a where a.recipient_id=new.recipient_id and
        a.reward_tier=z.tier and a.created_at>=(now() at time zone 'Asia/Baghdad')::date at time zone 'Asia/Baghdad')<z.max_daily_wins
 ) t where t.edge>roll order by t.edge limit 1;
 if not found then raise exception 'Lucky draw could not be settled';end if;
 if new.amount>9007199254740991/greatest(choice.multiplier-1,1)
 then raise exception 'Lucky points maximum exceeded';end if;
 points:=new.amount*(choice.multiplier-1); -- extra points only, 0 for x1
 insert into phase3.lucky_awards(gift_event_id,sender_id,recipient_id,room_id,gift_id,
 quantity,base_coins,bonus_points,reward_tier,multiplier,odds_weight,rules_version)
 values(new.id,new.sender_id,new.recipient_id,new.room_id,new.gift_id,
 new.quantity,new.amount,points,choice.tier,choice.multiplier,choice.weight,cfg.version);
 return new;
end $function$;
CREATE OR REPLACE FUNCTION phase3.send_gift_checked(p_room_id uuid, p_recipient_id uuid, p_gift_id text, p_quantity integer, p_request_id uuid, p_expected_price bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=phase3.actor(); actual bigint; prior public.financial_operations%rowtype;
 response jsonb; winner phase3.lucky_awards%rowtype; coin_mode boolean; rules phase3.lucky_coin_rules%rowtype; vault toti_games.treasury%rowtype; total numeric; maximum integer; payout jsonb;
begin if auth.role() is distinct from 'service_role' and not public.otp_access_allowed() then raise exception 'OTP_VERIFICATION_REQUIRED' using errcode='42501'; end if;
 if p_request_id is null then raise exception 'Request ID required';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||p_request_id::text,0));
 select * into prior from public.financial_operations where actor_id=u and request_id=p_request_id;
 if found then
  if prior.operation<>'gift' then raise exception 'Idempotency key conflict';end if;
  if prior.payload<>jsonb_build_object('room',p_room_id,'recipient',p_recipient_id,'gift',p_gift_id,'quantity',p_quantity)
   then raise exception 'Idempotency payload conflict';end if;
  return prior.result;
 end if;
 select price into actual from public.gift_catalog where id=p_gift_id and is_active for share;
 if p_expected_price is null or actual is null or actual<>p_expected_price
 then raise exception 'Price changed; refresh and confirm again';end if;
 select approved into coin_mode from phase3.lucky_coin_release where singleton for share;
 if coin_mode and exists(select 1 from public.gift_catalog where id=p_gift_id and diamond_source_type='LUCKY_GIFT') then
   select * into strict rules from phase3.lucky_coin_rules where gift_id=p_gift_id for share;
   if p_quantity is null or p_quantity not in (1,7,17,77,777) then raise exception 'Invalid gift quantity'; end if;
   total:=actual::numeric*p_quantity;
   select max(i-1) into maximum from generate_subscripts(rules.weights,1) i where rules.weights[i]>0;
   select * into strict vault from toti_games.treasury where singleton for update;
   if total>9007199254740991 or total*maximum>9007199254740991 or vault.coins::numeric+total>9007199254740991
      or vault.coins::numeric-vault.reserved < greatest(total*(maximum-1),0) then raise exception 'LUCKY_POOL_CAPACITY'; end if;
   response:=phase3.send_gift(p_room_id,p_recipient_id,p_gift_id,p_quantity,p_request_id);
   payout:=phase3.settle_lucky_coin_gift((response->>'id')::uuid);
   response:=response||jsonb_build_object('luckyResult',payout,'balance',payout->'balance');
   update public.financial_operations set result=response where id=(response->>'id')::uuid;
   return response;
 end if;
 response:=phase3.send_gift(p_room_id,p_recipient_id,p_gift_id,p_quantity,p_request_id);
 select * into winner from phase3.lucky_awards where gift_event_id=(response->>'id')::uuid;
 if found then
  response:=response||jsonb_build_object('luckyResult',jsonb_build_object(
   'eventId',winner.event_id,'rewardTier',winner.reward_tier,'multiplier',winner.multiplier,
   'bonusPoints',winner.bonus_points,'baseCoins',winner.base_coins,
   'rulesVersion',winner.rules_version,'currency','LUCKY_POINTS_NON_REDEEMABLE'));
  update public.financial_operations set result=response where id=winner.gift_event_id;
 end if;
 return response;
end $function$;
CREATE OR REPLACE FUNCTION phase3.lucky_policy_read()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=phase3.actor(); cfg phase3.lucky_settings%rowtype;
begin if auth.role() is distinct from 'service_role' and not public.otp_access_allowed() then raise exception 'OTP_VERIFICATION_REQUIRED' using errcode='42501'; end if;
 select * into cfg from phase3.lucky_settings where singleton;
 if exists(select 1 from phase3.lucky_coin_release where singleton and approved) then
   return jsonb_build_object('enabled',cfg.enabled,'currency','COINS','tiers','[]'::jsonb,'gifts',coalesce((select jsonb_object_agg(r.gift_id,jsonb_build_object('version',r.version,'tiers',(select jsonb_agg(jsonb_build_object('rewardTier','x'||(i-1),'label','×'||(i-1),'weight',r.weights[i],'multiplier',i-1,'maxDailyWins',null) order by i) from generate_subscripts(r.weights,1) i where r.weights[i]>0))) from phase3.lucky_coin_rules r),'{}'::jsonb));
 end if;
 return jsonb_build_object('enabled',cfg.enabled,'currency','LUCKY_POINTS_NON_REDEEMABLE',
  'rule','Base diamonds stay equal to gift coins, Lucky bonus is noncash points only, never in agency targets or salaries.',
  'version',cfg.version,'tiers',coalesce((select jsonb_agg(
    jsonb_build_object('rewardTier',tier,'label',label,'weight',weight,'multiplier',multiplier,
    'maxDailyWins',max_daily_wins) order by sort_order,tier)
     from phase3.lucky_reward_tiers),'[]'::jsonb));
end $function$;
CREATE OR REPLACE FUNCTION public.phase3_send_gift_to_room(p_room_id uuid, p_recipient_ids uuid[], p_gift_id text, p_quantity integer, p_request_id uuid, p_expected_price bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  u uuid := phase3.actor();
  recipients uuid[];
  eligible_recipients uuid[];
  eligible_member_count bigint;
  recent_operations bigint;
  gift public.gift_catalog%rowtype;
  prior public.financial_operations%rowtype;
  payload jsonb;
  operation_id uuid;
  recipient_id uuid;
  child_request_id uuid;
  child_hash text;
  child_result jsonb;
  child_amount bigint;
  total_amount numeric := 0;
  results jsonb := '[]'::jsonb;
  answer jsonb;
begin
  if auth.uid() is null or u is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not public.otp_access_allowed() then
    raise exception 'OTP_VERIFICATION_REQUIRED' using errcode = '42501';
  end if;
  if p_room_id is null or p_gift_id is null or p_request_id is null
     or p_quantity is null or p_quantity not in (1, 7, 17, 77, 777)
     or p_expected_price is null or p_expected_price <= 0
     or p_recipient_ids is null or pg_catalog.cardinality(p_recipient_ids) < 1
     or pg_catalog.cardinality(p_recipient_ids) > 14
     or pg_catalog.array_position(p_recipient_ids, null) is not null then
    raise exception 'Invalid group gift request';
  end if;
  if (select pg_catalog.count(distinct input.recipient_id)
      from pg_catalog.unnest(p_recipient_ids) as input(recipient_id))
      <> pg_catalog.cardinality(p_recipient_ids) then
    raise exception 'Duplicate group gift recipient';
  end if;

  select pg_catalog.array_agg(input.recipient_id order by input.recipient_id)
    into recipients
  from pg_catalog.unnest(p_recipient_ids) as input(recipient_id);
  if u = any(recipients) then
    raise exception 'Self support cannot be included in a group gift';
  end if;

  payload := pg_catalog.jsonb_build_object(
    'room', p_room_id,
    'recipients', pg_catalog.to_jsonb(recipients),
    'gift', p_gift_id,
    'quantity', p_quantity,
    'expected_price', p_expected_price
  );

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(u::text || p_request_id::text, 0)
  );
  select * into prior
  from public.financial_operations
  where actor_id = u and request_id = p_request_id;
  if found then
    if prior.operation <> 'gift_room_group' or prior.payload <> payload then
      raise exception 'Idempotency key conflict';
    end if;
    return prior.result;
  end if;

  -- Serialize with seat assignment and hold all current memberships until commit.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_room_id::text, 0)
  );
  perform rm.user_id
  from public.room_members as rm
  where rm.room_id = p_room_id
  order by rm.user_id
  for share;
  select pg_catalog.count(*) into eligible_member_count
  from public.room_members as rm
  where rm.room_id = p_room_id
    and (rm.user_id = u or rm.user_id = any(recipients));
  if eligible_member_count <> pg_catalog.cardinality(recipients) + 1 then
    raise exception 'Room membership required' using errcode = '42501';
  end if;

  select coalesce(
    pg_catalog.array_agg(rm.user_id order by rm.user_id),
    array[]::uuid[]
  ) into eligible_recipients
  from public.room_members as rm
  where rm.room_id = p_room_id
    and rm.seat_no is not null
    and rm.user_id <> u;
  if eligible_recipients is distinct from recipients then
    raise exception 'Refresh the room seats before sending to everyone';
  end if;

  select * into gift
  from public.gift_catalog
  where id = p_gift_id and is_active
  for share;
  if not found or gift.price <> p_expected_price or gift.price <= 0 then
    raise exception 'Price changed or gift unavailable';
  end if;
  if gift.relationship_type_id is not null then
    raise exception 'CP gifts cannot be sent to all room members';
  end if;
  if not exists (
    select 1 from public.gift_categories
    where id = gift.category_id and enabled
  ) then
    raise exception 'Gift category unavailable';
  end if;
  if gift.price::numeric * p_quantity::numeric * pg_catalog.cardinality(recipients)::numeric > 9007199254740991 then
    raise exception 'Group gift amount out of range';
  end if;

  select pg_catalog.count(*) into recent_operations
  from public.financial_operations
  where actor_id = u and created_at > now() - interval '1 minute';
  -- One parent idempotency row plus one child financial operation per recipient.
  if recent_operations + pg_catalog.cardinality(recipients) > 29 then
    raise exception 'Group gift exceeds the current gift rate limit';
  end if;

  -- All recipients' stakes must be affordable before any child draw.
  if gift.diamond_source_type='LUCKY_GIFT' and exists(select 1 from phase3.lucky_coin_release where singleton and approved) then
    declare
      config phase3.lucky_coin_rules%rowtype;
      vault toti_games.treasury%rowtype;
      group_cost numeric:=gift.price::numeric*p_quantity*cardinality(recipients);
      maximum integer;
      sender_balance bigint;
    begin
      select * into strict config from phase3.lucky_coin_rules where gift_id=gift.id for share;
      select max(i-1) into maximum from generate_subscripts(config.weights,1) i where config.weights[i]>0;
      select * into strict vault from toti_games.treasury where singleton for update;
      if group_cost*maximum>9007199254740991 or vault.coins::numeric+group_cost>9007199254740991
        or vault.coins::numeric-vault.reserved<greatest(group_cost*(maximum-1),0) then
        raise exception 'LUCKY_POOL_CAPACITY';
      end if;
      perform user_id from public.wallets where user_id=u or user_id=any(recipients) order by user_id for update;
      select coins into strict sender_balance from public.wallets where user_id=u;
      if sender_balance<group_cost then raise exception 'Insufficient coins for all recipients';end if;
    end;
  end if;

  insert into public.financial_operations(actor_id, request_id, operation, payload)
  values (u, p_request_id, 'gift_room_group', payload)
  returning id into operation_id;

  foreach recipient_id in array recipients loop
    child_hash := pg_catalog.md5(
      u::text || ':' || p_request_id::text || ':' || recipient_id::text
    );
    child_request_id := (
      pg_catalog.substr(child_hash, 1, 8) || '-' ||
      pg_catalog.substr(child_hash, 9, 4) || '-4' ||
      pg_catalog.substr(child_hash, 14, 3) || '-8' ||
      pg_catalog.substr(child_hash, 18, 3) || '-' ||
      pg_catalog.substr(child_hash, 21, 12)
    )::uuid;

    child_result := phase3.send_gift_checked(
      p_room_id,
      recipient_id,
      p_gift_id,
      p_quantity,
      child_request_id,
      p_expected_price
    );
    if child_result is null or child_result->>'id' is null then
      raise exception 'Gift delivery was not confirmed';
    end if;
    child_amount := (child_result->>'amount')::bigint;
    total_amount := total_amount + child_amount;
    results := results || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'recipient_id', recipient_id,
        'result', child_result
      )
    );
  end loop;

  answer := pg_catalog.jsonb_build_object(
    'id', operation_id,
    'status', 'completed',
    'amount', total_amount,
    'recipient_count', pg_catalog.cardinality(recipients),
    'results', results
  );
  update public.financial_operations
  set result = answer
  where actor_id = u and request_id = p_request_id;
  return answer;
end
$function$
;

DO $test$
declare
 s uuid:=gen_random_uuid(); r uuid:=gen_random_uuid(); t uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid(); room uuid;
 req uuid; ans jsonb; again jsonb; b bigint; before_v bigint; w integer[]; m integer; expected bigint; expected_v bigint; denied boolean:=false;
begin
 insert into auth.users(id,email,email_confirmed_at,created_at,updated_at,raw_user_meta_data)
 values(s,s::text||'@example.invalid',now(),now(),now(),'{}'),(r,r::text||'@example.invalid',now(),now(),now(),'{}'),(t,t::text||'@example.invalid',now(),now(),now(),'{}');
 insert into auth.sessions(id,user_id,created_at,updated_at,aal) values(sid,s,now(),now(),'aal1');
 perform set_config('request.jwt.claims',jsonb_build_object('sub',s,'role','authenticated','session_id',sid,'aal','aal1')::text,true);
 insert into public.rooms(owner_id,title) values(s,'Rollback fixture') returning id into room;
 insert into public.room_members(room_id,user_id,seat_no) values(room,s,1),(room,r,2),(room,t,3);
 update public.wallets set coins=1000 where user_id=s;
 if not found then raise exception 'fixture wallet missing';end if;
 insert into public.wallet_ledger(user_id,currency,amount_change,balance_after,operation_id,kind) values(s,'coins',1000,1000,gen_random_uuid(),'owner_grant');
 select coins into before_v from toti_games.treasury where singleton;
 expected:=1000;expected_v:=before_v;
 update phase3.lucky_coin_release set approved=true where singleton;
 foreach m in array array[0,1,5,10] loop
  w:=array_fill(0,array[11]);w[m+1]:=10000;
  insert into phase3.lucky_coin_rules(gift_id,version,weights) values('lucky-clover',m+1,w) on conflict(gift_id) do update set version=excluded.version,weights=excluded.weights;
  req:=gen_random_uuid();
  ans:=public.phase3_send_gift(room,r,'lucky-clover',1,req,100);
  expected:=expected-100+100*m;expected_v:=expected_v+100-100*m;
  select coins into b from public.wallets where user_id=s;
  if b<>expected or (ans->'luckyResult'->>'rewardCoins')::bigint is distinct from (100*m)::bigint or (ans->'luckyResult'->>'multiplier')::integer is distinct from m then raise exception 'wrong balance or result at multiplier %: %',m,ans;end if;
  if (select coins from toti_games.treasury where singleton)<>expected_v then raise exception 'wrong treasury';end if;
  again:=public.phase3_send_gift(room,r,'lucky-clover',1,req,100);
  if again is distinct from ans or (select coins from public.wallets where user_id=s)<>expected then raise exception 'replay mismatch';end if;
 end loop;
 if (select diamonds from public.wallets where user_id=r)<>400 then raise exception 'recipient gift credit mismatch';end if;
 if (select count(*) from phase3.lucky_coin_settlements where gift_event_id in (select id from public.gift_events where sender_id=s))<>4 then raise exception 'settlement log mismatch';end if;
 -- The winning draw may not fund other stakes in a single group request.
 begin
  perform public.phase3_send_gift_to_room(room,array[r,t],'lucky-clover',17,gen_random_uuid(),100);
 exception when others then
  if sqlerrm<>'Insufficient coins for all recipients' then raise;end if;denied:=true;
 end;
 if not denied or (select coins from public.wallets where user_id=s)<>expected then raise exception 'group preflight failed';end if;
 req:=gen_random_uuid();
 ans:=public.phase3_send_gift_to_room(room,array[r,t],'lucky-clover',1,req,100);
 expected:=expected-200+2000;expected_v:=expected_v+200-2000;
 if (select coins from public.wallets where user_id=s)<>expected or (select coins from toti_games.treasury where singleton)<>expected_v or jsonb_array_length(ans->'results')<>2 then raise exception 'group settlement mismatch';end if;
 again:=public.phase3_send_gift_to_room(room,array[r,t],'lucky-clover',1,req,100);
 if again is distinct from ans or (select coins from public.wallets where user_id=s)<>expected then raise exception 'group replay mismatch';end if;
end $test$;
rollback;
select true as four_single_cases_group_and_replays_passed,to_regclass('phase3.lucky_coin_release') is null as rollback_verified;


-- No odds are seeded: production probabilities need explicit approval.
-- Before enabling: bind disclosed version to single/group send requests, prevent group
-- stake recycling, include lucky settlements in monthly treasury accounting, test live
-- authenticated calls on isolated data, and update admin UI/readiness/history.
-- No user wallet has been changed by preparing this file.
