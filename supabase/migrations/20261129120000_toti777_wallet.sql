begin;

insert into toti_practice_games.catalog (code) values ('toti-777');
alter table toti_games.entries drop constraint entries_stake_check,
  add constraint entries_stake_check check (
    case game
      when 'toti-food' then stake in (1000, 5000, 10000, 50000, 100000)
      when 'toti-777' then stake in (100,250,500,1000,2500,5000,10000,25000,50000,100000,250000,500000,750000,1000000)
      else stake between 10 and 1000 end
  );
drop index toti_games.games_entries_single_pick;
create unique index games_entries_single_pick on toti_games.entries (player, game, starts_at)
  where game not in ('toti-food', 'toti-777');
create index games_777_history on toti_games.entries (player, closed_at desc)
  where game = 'toti-777';

create table toti_games.slot_config (
  singleton boolean primary key default true check (singleton),
  release_approved boolean not null default false
);
alter table toti_games.slot_config enable row level security;
revoke all on toti_games.slot_config from public, anon, authenticated;
insert into toti_games.slot_config default values;

create function toti_games.slot_round(e toti_games.entries) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', e.request_id, 'userId', e.player,
    'date', (extract(epoch from e.closed_at) * 1000)::bigint, 'amount', e.stake,
    'line', e.selection->'line', 'result', e.selection->'result', 'reward', e.paid, 'status', e.status);
$$;

create function public.totichat_777_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := toti_practice_games.player();
begin
  return jsonb_build_object(
    'enabled', (select release_approved from toti_games.slot_config where singleton)
      and exists (select 1 from toti_games.treasury where singleton),
    'balance', (select coins from public.wallets where user_id = actor),
    'history', (select coalesce(jsonb_agg(toti_games.slot_round(e) order by e.closed_at desc), '[]')
      from (select * from toti_games.entries where player = actor and game = 'toti-777'
        order by closed_at desc limit 30) e),
    'leaders', (select coalesce(jsonb_agg(jsonb_build_object('id', e.player, 'name', p.display_name,
      'image', p.avatar_url, 'total', e.total) order by e.total desc, e.player), '[]')
      from (select player, sum(paid) total from toti_games.entries where game = 'toti-777' and paid > 0
        group by player order by total desc, player limit 7) e join public.profiles p on p.id = e.player));
end;
$$;

create function public.totichat_777_spin(p_request uuid, p_stake bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := toti_practice_games.player();
  vault toti_games.treasury;
  entry toti_games.entries;
  operation uuid;
  balance bigint;
  payout bigint;
  outcome text;
  symbols constant text[] := array['seven','crown','diamond','coins','bell','cherries'];
  factors constant integer[] := array[77,35,25,18,12,8];
  a integer;
  b integer;
  c integer;
  line text[];
  played_at timestamptz;
  bucket timestamptz;
begin
  if p_request is null or p_stake is null or p_stake not in
    (100,250,500,1000,2500,5000,10000,25000,50000,100000,250000,500000,750000,1000000) then
    raise exception 'SLOT_INVALID_STAKE';
  end if;
  select * into vault from toti_games.treasury where singleton for update;
  if not found then raise exception 'SLOT_NOT_FUNDED'; end if;
  select * into entry from toti_games.entries where player = actor and request_id = p_request;
  if found then
    if (entry.game, entry.stake) is distinct from ('toti-777'::text, p_stake) then
      raise exception 'SLOT_REQUEST_CONFLICT';
    end if;
    return jsonb_build_object('round', toti_games.slot_round(entry), 'state', public.totichat_777_state());
  end if;
  perform 1 from toti_games.slot_config where singleton and release_approved for share;
  if not found then raise exception 'SLOT_RELEASE_APPROVAL_REQUIRED'; end if;
  if vault.coins - vault.reserved < p_stake * 76 or vault.coins > 9007199254740991 - p_stake then
    raise exception 'SLOT_POOL_CAPACITY';
  end if;
  update public.wallets set coins = coins - p_stake, updated_at = clock_timestamp()
    where user_id = actor and coins between p_stake and 9007199254740991 - p_stake * 76
    returning coins into balance;
  if not found then raise exception 'SLOT_WALLET_UNAVAILABLE'; end if;

  a := toti_games.random_below(6) + 1;
  b := toti_games.random_below(6) + 1;
  c := toti_games.random_below(6) + 1;
  line := array[symbols[a], symbols[b], symbols[c]];
  outcome := case when a = b and b = c then case when a = 1 then 'grand' else 'win' end
    when a = b or b = c then 'pair' else 'miss' end;
  payout := p_stake * case when a = b and b = c then factors[a] when a = b or b = c then 2 else 0 end;
  played_at := clock_timestamp();
  bucket := date_bin(interval '30 seconds', played_at, timestamptz '2000-01-01 00:00:00+00');
  insert into public.financial_operations (actor_id, request_id, operation, payload, status, result)
    values (actor, p_request, 'games_entry', jsonb_build_object('game','toti-777','stake',p_stake),
      'completed', jsonb_build_object('stake',p_stake,'paid',payout,'status','settled','line',line))
    returning id into operation;
  insert into toti_games.rounds (game, starts_at, resolved_at, result)
    values ('toti-777', bucket, played_at, '{}'::jsonb) on conflict do nothing;
  insert into toti_games.entries (player, request_id, game, starts_at, stake, liability,
    selection, operation_id, paid, status, closed_at)
    values (actor, p_request, 'toti-777', bucket, p_stake, p_stake * 77,
      jsonb_build_object('line',line,'result',outcome), operation, payout, 'settled', played_at)
    returning * into entry;
  insert into public.wallet_ledger (user_id, currency, amount_change, balance_after, operation_id, transaction_id, kind)
    values (actor, 'coins', -p_stake, balance, gen_random_uuid(), operation, 'transfer_sent');
  insert into toti_games.ledger (operation_id, kind, delta, balance_after)
    values (operation, 'stake', p_stake, vault.coins + p_stake);
  update toti_games.treasury set coins = coins + p_stake - payout where singleton;
  if payout > 0 then
    update public.wallets set coins = coins + payout, updated_at = clock_timestamp()
      where user_id = actor returning coins into balance;
    insert into public.wallet_ledger (user_id, currency, amount_change, balance_after, operation_id, transaction_id, kind)
      values (actor, 'coins', payout, balance, gen_random_uuid(), operation, 'transfer_received');
    insert into toti_games.ledger (operation_id, kind, delta, balance_after)
      values (operation, 'payout', -payout, vault.coins + p_stake - payout);
  end if;
  return jsonb_build_object('round', toti_games.slot_round(entry), 'state', public.totichat_777_state());
end;
$$;

create function public.totichat_777_admin() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform toti_practice_games.player();
  if phase3.admin_section_allowed('games.manage') is distinct from true then
    raise exception 'SLOT_ADMIN_REQUIRED' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(toti_games.slot_round(e) order by e.closed_at desc), '[]')
    from (select * from toti_games.entries where game = 'toti-777' order by closed_at desc limit 50) e);
end;
$$;

revoke all on function toti_games.slot_round(toti_games.entries) from public, anon, authenticated;
revoke all on function public.totichat_777_state(), public.totichat_777_spin(uuid,bigint),
  public.totichat_777_admin() from public, anon, authenticated;
grant execute on function public.totichat_777_state(), public.totichat_777_spin(uuid,bigint),
  public.totichat_777_admin() to authenticated;
commit;
