-- Blind replay admission and cash settlement for the game ledger only.
-- This migration provisions no season, account, linkage, stake, or funds.
-- Enrollment requires an independently verified character/game-wallet binding.
create schema ckq_game_round_private;
revoke all on schema ckq_game_round_private from public, anon, authenticated, service_role;

create table ckq_game_round_private.wallet_bindings (
  character_id uuid primary key references ckq_room_paper_private.character_bindings(character_id),
  game_account_id uuid not null unique references ckq_replay_private.accounts(id)
);
create table ckq_game_round_private.seasons (
  season_id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  stake_cents bigint not null check (stake_cents between 1 and 100000000),
  accepting boolean not null default false
);
create table ckq_game_round_private.admissions (
  character_id uuid not null references ckq_game_round_private.wallet_bindings(character_id),
  season_id uuid not null references ckq_game_round_private.seasons(season_id),
  run_id uuid not null unique references ckq_replay_private.settlements(run_id),
  choice text not null check (choice ~ '^[A-J]$'),
  primary key (character_id,season_id)
);
alter table ckq_game_round_private.wallet_bindings enable row level security;
alter table ckq_game_round_private.seasons enable row level security;
alter table ckq_game_round_private.admissions enable row level security;
revoke all on all tables in schema ckq_game_round_private from public, anon, authenticated, service_role;

-- Accessed solely by the first party server after verifying the caller's session.
create function public.ckq_blind_game_join(p_owner uuid,p_character uuid,p_season uuid,p_choice text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g uuid; s ckq_game_round_private.seasons%rowtype; joined ckq_game_round_private.admissions%rowtype;
  r uuid; now_at timestamptz := statement_timestamp();
begin
 if p_choice is null or p_choice !~ '^[A-J]$' then return null; end if;
 select b.game_account_id into g from ckq_game_round_private.wallet_bindings b
   join ckq_room_paper_private.character_bindings c on c.character_id=b.character_id
   where c.owner_id=p_owner and c.character_id=p_character for share of b,c;
 if not found then return null; end if;
 select * into s from ckq_game_round_private.seasons where season_id=p_season for share;
 if not found then return null; end if;
 perform 1 from ckq_replay_private.accounts where id=g for update;
 if not found then return null; end if;
 select * into joined from ckq_game_round_private.admissions where character_id=p_character and season_id=p_season;
 if found then
   if joined.choice<>p_choice then return jsonb_build_object('status','already_joined'); end if;
   return jsonb_build_object('status','joined','run_id',joined.run_id,'starts_at',s.starts_at,'ends_at',s.starts_at+interval '10 minutes');
 end if;
 if not s.accepting or now_at<s.starts_at or now_at>=s.starts_at+interval '9 minutes 30 seconds' then
   return jsonb_build_object('status','entry_closed');
 end if;
 r:=gen_random_uuid();
 if not public.ckq_replay_reserve(g,p_season,r,s.stake_cents,s.starts_at+interval '10 minutes') then
   return jsonb_build_object('status','cannot_reserve');
 end if;
 insert into ckq_game_round_private.admissions values(p_character,p_season,r,p_choice);
 return jsonb_build_object('status','joined','run_id',r,'starts_at',s.starts_at,'ends_at',s.starts_at+interval '10 minutes');
end;
$$;
-- p_credit is computed from private replay results by the trusted first-party server, never taken from a client order.
create function public.ckq_blind_game_finish(p_owner uuid,p_character uuid,p_run uuid,p_credit bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid;
begin
 select b.game_account_id into a from ckq_game_round_private.wallet_bindings b
   join ckq_room_paper_private.character_bindings c on c.character_id=b.character_id
   join ckq_game_round_private.admissions r on r.character_id=b.character_id
   where c.owner_id=p_owner and c.character_id=p_character and r.run_id=p_run
   for share of b,c;
 if not found then return null; end if;
 return public.ckq_replay_finalize(a,p_run,p_credit);
end;
$$;
revoke all on function public.ckq_blind_game_join(uuid,uuid,uuid,text), public.ckq_blind_game_finish(uuid,uuid,uuid,bigint)
  from public, anon, authenticated;
grant execute on function public.ckq_blind_game_join(uuid,uuid,uuid,text), public.ckq_blind_game_finish(uuid,uuid,uuid,bigint) to service_role;
