-- Additive private foundations only; existing gift RPCs are unchanged.
-- No production odds, and approved remains false.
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

revoke all on function phase3.settle_lucky_coin_gift(uuid) from service_role;
revoke all on phase3.lucky_coin_release,phase3.lucky_coin_rules,phase3.lucky_coin_settlements from service_role;
