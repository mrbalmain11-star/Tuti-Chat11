-- Draft: not a deployed migration. Existing non-redeemable lucky policy is unchanged.
-- Run in a disposable database / review before moving to supabase/migrations.
begin;
create or replace function phase3.lucky_coin_settlement_quote(
  p_balance bigint, p_unit_price bigint, p_quantity integer, p_multiplier integer
) returns table (cost bigint, balance_after_debit bigint, reward bigint, final_balance bigint, net_change bigint)
language plpgsql immutable security invoker set search_path = ''
as $$
declare
  limit_coins constant bigint := 9007199254740991;
  c numeric;
  r numeric;
  f numeric;
begin
  if p_balance is null or p_unit_price is null or p_quantity is null or p_multiplier is null
    or p_balance not between 0 and limit_coins or p_unit_price not between 1 and limit_coins
    or p_quantity not in (1,7,17,77,777) or p_multiplier not between 0 and 10 then
    raise exception 'INVALID_LUCKY_INPUT' using errcode='22023';
  end if;
  c := p_unit_price::numeric * p_quantity;
  if c > p_balance then raise exception 'INSUFFICIENT_COINS' using errcode='22023'; end if;
  r := c * p_multiplier;
  f := p_balance - c + r;
  if r > limit_coins or f > limit_coins then raise exception 'COIN_LIMIT_EXCEEDED' using errcode='22003'; end if;
  return query select c::bigint, (p_balance-c)::bigint, r::bigint, f::bigint, (r-c)::bigint;
end;
$$;
revoke all on function phase3.lucky_coin_settlement_quote(bigint,bigint,integer,integer) from public, anon, authenticated;

-- Regression checks. These do not touch any user wallet or perform a random draw.
do $$
declare b bigint; r bigint; n bigint;
begin
  select final_balance,reward,net_change into b,r,n from phase3.lucky_coin_settlement_quote(1000,100,1,0);
  if (b,r,n) is distinct from (900::bigint,0::bigint,-100::bigint) then raise exception 'loss test'; end if;
  select final_balance,reward,net_change into b,r,n from phase3.lucky_coin_settlement_quote(b,100,1,1);
  if (b,r,n) is distinct from (900::bigint,100::bigint,0::bigint) then raise exception 'refund test'; end if;
  select final_balance,reward,net_change into b,r,n from phase3.lucky_coin_settlement_quote(b,100,1,5);
  if (b,r,n) is distinct from (1300::bigint,500::bigint,400::bigint) then raise exception 'x5 test'; end if;
  select final_balance,reward,net_change into b,r,n from phase3.lucky_coin_settlement_quote(b,100,1,10);
  if (b,r,n) is distinct from (2200::bigint,1000::bigint,900::bigint) then raise exception 'x10 test'; end if;
  select final_balance,reward,net_change into b,r,n from phase3.lucky_coin_settlement_quote(1000,100,7,2);
  if (b,r,n) is distinct from (1700::bigint,1400::bigint,700::bigint) then raise exception 'quantity test'; end if;
  begin
    perform phase3.lucky_coin_settlement_quote(99,100,1,0);
    raise exception 'insufficient balance accepted';
  exception when sqlstate '22023' then null; end;
  begin
    perform phase3.lucky_coin_settlement_quote(1000,100,1,11);
    raise exception 'invalid multiplier accepted';
  exception when sqlstate '22023' then null; end;
end;
$$;
rollback;

-- Integration intentionally pending:
-- approve publicly disclosed per-gift odds (including x0), funding and recipient
-- diamond accounting; review paid-payout eligibility and financial reconciliation.
-- Preserve request idempotency, room membership, wallet locking and ledger ordering.
-- Do not expose this function as an RPC or replace the existing noncash policy.
