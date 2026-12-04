-- Existing verified room gift comment; no change to reward rules or balances.
CREATE OR REPLACE FUNCTION phase3.announce_verified_room_gift()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 sender_label text;
 recipient_label text;
 gift_label text;
 gift_icon text;
 safe_body text;
 result_suffix text;
 returned_coins bigint;
 bonus_points bigint;
 result_multiplier integer;
begin
 -- Financial RPC inserts gift_events only after it committed both balance
 -- mutations, but independently verify the final durable ledger rows.
 if not exists(
   select 1 from public.financial_operations f
   where f.id=new.id and f.operation='gift' and f.status='completed'
 ) then return new;end if;

 if not exists(
   select 1 from public.wallet_ledger l
   where l.transaction_id=new.id and l.user_id=new.sender_id
     and l.kind='gift_sent' and l.currency='coins'
     and l.amount_change=-new.amount
 ) then return new;end if;

 if not exists(
   select 1 from public.wallet_ledger l
   where l.transaction_id=new.id and l.user_id=new.recipient_id
     and l.kind='gift_received' and l.currency='diamonds'
     and l.amount_change=new.amount
 ) then return new;end if;

 select display_name into sender_label
 from public.profiles where id=new.sender_id;
 select display_name into recipient_label
 from public.profiles where id=new.recipient_id;
 select name,icon into gift_label,gift_icon
 from public.gift_catalog where id=new.gift_id;

 safe_body := left(
   coalesce(nullif(btrim(gift_icon),''),'🎁')
   || ' ' || coalesce(nullif(btrim(sender_label),''),'Member')
   || ' → ' || coalesce(nullif(btrim(recipient_label),''),'Member')
   || ': ' || coalesce(nullif(btrim(gift_label),''),'Gift')
   || ' × ' || new.quantity::text,
   500
 );

 -- Publish only confirmed reward amounts, not a client claim.
 if new.diamond_source_type='LUCKY_GIFT' then
   select s.reward,s.multiplier into returned_coins,result_multiplier
   from phase3.lucky_coin_settlements s
   join public.financial_operations f on f.id=s.payout_operation_id
   where s.gift_event_id=new.id and s.cost=new.amount
     and f.operation='lucky_coin_reward' and f.status='completed'
     and f.actor_id=new.sender_id and f.payload->>'giftEventId'=new.id::text
     and (s.reward=0 or exists (
       select 1 from public.wallet_ledger l where l.transaction_id=s.payout_operation_id
       and l.user_id=new.sender_id and l.currency='coins' and l.amount_change=s.reward
     ));
   if found then
     result_suffix := ' | نتيجة الحظ ×'||result_multiplier::text||': المبلغ المعاد '||returned_coins::text||' كونز';
     if returned_coins>new.amount then
       result_suffix := result_suffix||'، صافي الربح '||(returned_coins-new.amount)::text||' كونز';
     end if;
   elsif not exists(select 1 from phase3.lucky_coin_settlements where gift_event_id=new.id) then
     select a.bonus_points,a.multiplier into bonus_points,result_multiplier
     from phase3.lucky_awards a where a.gift_event_id=new.id and a.sender_id=new.sender_id;
     if found then
       result_suffix := ' | نتيجة الحظ ×'||result_multiplier::text||': '||bonus_points::text||' نقطة غير قابلة للتحويل';
     end if;
   end if;
   if result_suffix is not null then safe_body:=left(safe_body,500-char_length(result_suffix))||result_suffix; end if;
 end if;
 -- Only one room-chat row can exist per settled gift operation. A client
 -- never receives INSERT permissions on room_messages or on this trigger.
 insert into public.room_messages(
   room_id,sender_id,body,event_kind,gift_event_id
 ) values(
   new.room_id,new.sender_id,safe_body,'gift',new.id
 ) on conflict(gift_event_id) do nothing;
 return new;
end $function$
;
revoke execute on function phase3.announce_verified_room_gift() from public,anon,authenticated,service_role;