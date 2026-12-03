begin;

-- Keep prior rounds and ledger records available for settlement and audit.
-- Both legacy entry RPCs consult this catalog before accepting new rounds.
update toti_practice_games.catalog
set enabled = false, implemented = false
where code = 'slot';

alter table toti_practice_games.catalog
  add constraint retired_slot_disabled check (code <> 'slot' or not enabled);

commit;
