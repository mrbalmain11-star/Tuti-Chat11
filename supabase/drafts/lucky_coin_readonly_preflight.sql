-- Read-only release preflight. No account IDs, balances, or configuration are modified.
with vault as (
 select coins::numeric as coins, reserved::numeric as reserved
 from toti_games.treasury where singleton
), ledger as (
 select (select coalesce(sum(delta),0) from toti_games.ledger)
      + (select coalesce(sum(amount),0) from toti_finance.postings where account='games') as net
), pending as (
 select coalesce(sum(liability),0) as reserved from toti_games.entries where status='pending'
), exposure as (
 select id,name,price::numeric as price,
        price::numeric*777 as max_single_cost,
        price::numeric*777*10 as max_single_reward,
        price::numeric*777*9 as max_single_net,
        price::numeric*777*9*14 as max_group_net
 from public.gift_catalog where category_id='luck' and archived_at is null
), calculations(balance,cost,multiplier,expected) as (
 values (1000::numeric,100::numeric,0,900::numeric),
        (900,100,1,900),(900,100,5,1300),(1300,100,10,2200),
        (1000,700,2,1700)
)
select jsonb_build_object(
 'readOnly',true,
 'treasury',jsonb_build_object('balance',v.coins,'reserved',v.reserved,
  'available',v.coins-v.reserved,'ledgerMatches',v.coins=l.net,
  'reserveMatches',v.reserved=p.reserved),
 'exposures',(select jsonb_agg(to_jsonb(e)||jsonb_build_object(
   'singleCapacity',v.coins-v.reserved>=e.max_single_net,
   'groupCapacity',v.coins-v.reserved>=e.max_group_net) order by e.price) from exposure e),
 'arithmeticPass',(select bool_and(balance-cost+cost*multiplier=expected) from calculations),
 'flags',jsonb_build_object('active',(select count(*) from public.gift_catalog where category_id='nation' and is_active),
  'incorrectPrice',(select count(*) from public.gift_catalog where category_id='nation' and is_active and price<>6999),
  'excludedActive',(select count(*) from public.gift_catalog where id in ('flag-il','flag-kw') and is_active)),
 'luckyActive',(select count(*) from public.gift_catalog where category_id='luck' and is_active),
 'coinSchemaInstalled',to_regclass('phase3.lucky_coin_release') is not null,
 'releaseReady',false,
 'remaining','Approved disclosed per-gift odds, version-bound requests, full isolated authenticated integration tests, reconciliation, Android verification'
) from vault v cross join ledger l cross join pending p;
