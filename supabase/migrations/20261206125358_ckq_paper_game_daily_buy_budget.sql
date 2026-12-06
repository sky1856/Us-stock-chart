-- Common G purchase budget (not used by the old USD investment popup).
-- Zero effect on wallet balances; the trusted game order path will call it in
-- the same transaction as the fill, using verified value and fill identity.
create table ckq_game_round_private.paper_buy_days (
  account_id uuid not null references ckq_replay_private.accounts(id) on delete cascade,
  kst_day date not null,
  opening_cents bigint not null check (opening_cents>=0),
  used_cents bigint not null default 0 check(used_cents>=0 and used_cents<=floor(opening_cents::numeric*3/10)),
  primary key(account_id,kst_day)
);
create table ckq_game_round_private.paper_buy_fills (
  account_id uuid not null references ckq_replay_private.accounts(id) on delete cascade,
  fill_id uuid not null,
  kst_day date not null,
  amount_cents bigint not null check(amount_cents>0),
  primary key(account_id,fill_id),
  foreign key(account_id,kst_day) references ckq_game_round_private.paper_buy_days(account_id,kst_day) on delete cascade
);
alter table ckq_game_round_private.paper_buy_days enable row level security;
alter table ckq_game_round_private.paper_buy_fills enable row level security;
revoke all on table ckq_game_round_private.paper_buy_days,ckq_game_round_private.paper_buy_fills from public,anon,authenticated,service_role;

-- Preserve midnight balance without waking every account at midnight:
-- record the pre-change balance on that day's first G change. Admission alone
-- uses the same account lock, so it cannot observe a later credit as the baseline.
create function ckq_game_round_private.capture_paper_buy_opening()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.game_cents is distinct from new.game_cents then
    insert into ckq_game_round_private.paper_buy_days(account_id,kst_day,opening_cents)
      values(old.id,(clock_timestamp() at time zone 'Asia/Seoul')::date,old.game_cents)
      on conflict(account_id,kst_day) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function ckq_game_round_private.capture_paper_buy_opening() from public,anon,authenticated,service_role;
create trigger ckq_paper_buy_opening after update of game_cents on ckq_replay_private.accounts
  for each row execute function ckq_game_round_private.capture_paper_buy_opening();

create function ckq_game_round_private.use_paper_buy_budget(p_account uuid,p_fill uuid,p_cost bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  balance bigint;
  ledger ckq_game_round_private.paper_buy_days%rowtype;
  previous ckq_game_round_private.paper_buy_fills%rowtype;
  day_kst date;
  allowance bigint;
begin
  if (p_fill is null)<>(p_cost is null) or (p_cost is not null and p_cost<1) then
    return jsonb_build_object('status','invalid_cost');
  end if;
  select game_cents into balance from ckq_replay_private.accounts where id=p_account for update;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  day_kst:=(clock_timestamp() at time zone 'Asia/Seoul')::date;
  insert into ckq_game_round_private.paper_buy_days(account_id,kst_day,opening_cents)
    values(p_account,day_kst,balance) on conflict(account_id,kst_day) do nothing;
  select * into strict ledger from ckq_game_round_private.paper_buy_days
    where account_id=p_account and kst_day=day_kst;
  allowance:=floor(ledger.opening_cents::numeric*3/10);
  if p_fill is not null then
    select * into previous from ckq_game_round_private.paper_buy_fills where account_id=p_account and fill_id=p_fill;
    if found then
      return jsonb_build_object('status',case when previous.amount_cents=p_cost then 'already_recorded' else 'fill_conflict' end,
        'day',day_kst,'cap_cents',allowance,'used_cents',ledger.used_cents,'remaining_cents',allowance-ledger.used_cents);
    end if;
    if p_cost>allowance-ledger.used_cents then
      return jsonb_build_object('status','daily_limit','day',day_kst,'cap_cents',allowance,
        'used_cents',ledger.used_cents,'remaining_cents',allowance-ledger.used_cents);
    end if;
    insert into ckq_game_round_private.paper_buy_fills values(p_account,p_fill,day_kst,p_cost);
    update ckq_game_round_private.paper_buy_days set used_cents=used_cents+p_cost
      where account_id=p_account and kst_day=day_kst returning * into strict ledger;
  end if;
  return jsonb_build_object('status',case when p_fill is null then 'budget' else 'recorded' end,
    'day',day_kst,'cap_cents',allowance,'used_cents',ledger.used_cents,'remaining_cents',allowance-ledger.used_cents);
end;
$$;
revoke all on function ckq_game_round_private.use_paper_buy_budget(uuid,uuid,bigint) from public,anon,authenticated,service_role;
