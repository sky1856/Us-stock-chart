-- Verified two-step linking of EXISTING game wallets. This migration creates no
-- account, imports no legacy value, and cannot mint, transfer, or edit cash.
create table ckq_game_round_private.wallet_link_approvals (
  character_id uuid primary key references ckq_room_paper_private.character_bindings(character_id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  game_account_id uuid unique not null references ckq_replay_private.accounts(id) on delete cascade,
  expires_at timestamptz not null,
  confirmed_at timestamptz
);
alter table ckq_game_round_private.wallet_link_approvals enable row level security;
revoke all on table ckq_game_round_private.wallet_link_approvals from public, anon, authenticated, service_role;

-- Only the first-party administrator may enter an independently verified pairing.
-- The application must never derive this pairing from a display name, public
-- leaderboard, body-supplied ownership, browser slot, or emailed guess.
create function public.ckq_prepare_verified_game_wallet_link(p_owner uuid,p_character uuid,p_account uuid)
returns text language plpgsql security definer set search_path='' as $$
declare b ckq_game_round_private.wallet_link_approvals%rowtype;
begin
  perform 1 from ckq_room_paper_private.character_bindings
  where character_id=p_character and owner_id=p_owner for update;
  if not found then return 'unavailable'; end if;
  perform 1 from ckq_replay_private.accounts where id=p_account for update;
  if not found then return 'unavailable'; end if;
  if exists(select 1 from ckq_game_round_private.wallet_bindings where character_id=p_character or game_account_id=p_account) then
    return 'already_linked';
  end if;
  select * into b from ckq_game_round_private.wallet_link_approvals where character_id=p_character;
  if found then
    if b.owner_id<>p_owner or b.game_account_id<>p_account or b.confirmed_at is not null then return 'unavailable'; end if;
    update ckq_game_round_private.wallet_link_approvals set expires_at=statement_timestamp()+interval '30 minutes'
      where character_id=p_character;
    return 'ready';
  end if;
  if exists(select 1 from ckq_game_round_private.wallet_link_approvals where game_account_id=p_account) then
    return 'unavailable';
  end if;
  insert into ckq_game_round_private.wallet_link_approvals(character_id,owner_id,game_account_id,expires_at)
    values(p_character,p_owner,p_account,statement_timestamp()+interval '30 minutes');
  return 'ready';
end;
$$;

-- This is the only end-user write: it consumes an approved pairing while using
-- the authenticated owner from the session, not from supplied arguments.
create function public.ckq_confirm_my_game_wallet_link(p_character uuid)
returns text language plpgsql security definer set search_path='' as $$
declare owner uuid := auth.uid(); b ckq_game_round_private.wallet_link_approvals%rowtype;
begin
  if owner is null then return 'unavailable'; end if;
  perform 1 from ckq_room_paper_private.character_bindings where character_id=p_character and owner_id=owner for update;
  if not found then return 'unavailable'; end if;
  if exists(select 1 from ckq_game_round_private.wallet_bindings where character_id=p_character) then return 'linked'; end if;
  select * into b from ckq_game_round_private.wallet_link_approvals
    where character_id=p_character and owner_id=owner and confirmed_at is null and expires_at>statement_timestamp();
  if not found then return 'unavailable'; end if;
  perform 1 from ckq_replay_private.accounts a where a.id=b.game_account_id for update;
  if not found then return 'unavailable'; end if;
  if exists(select 1 from ckq_game_round_private.wallet_bindings where game_account_id=b.game_account_id) then
    return 'unavailable';
  end if;
  insert into ckq_game_round_private.wallet_bindings(character_id,game_account_id)
    values(p_character,b.game_account_id);
  update ckq_game_round_private.wallet_link_approvals set confirmed_at=statement_timestamp() where character_id=p_character;
  return 'linked';
end;
$$;

create function public.ckq_my_game_wallets()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'character_id', c.character_id, 'name', c.display_name,
    'status', case when a.id is not null then 'linked'
       when p.expires_at>statement_timestamp() and p.confirmed_at is null then 'ready' else 'unlinked' end,
    'game_cents', a.game_cents
  ) order by c.created_at,c.character_id),'[]'::jsonb)
  from ckq_room_paper_private.character_bindings c
  left join ckq_game_round_private.wallet_bindings b on b.character_id=c.character_id
  left join ckq_replay_private.accounts a on a.id=b.game_account_id
  left join ckq_game_round_private.wallet_link_approvals p on p.character_id=c.character_id and p.owner_id=c.owner_id
  where c.owner_id=auth.uid();
$$;
revoke all on function public.ckq_prepare_verified_game_wallet_link(uuid,uuid,uuid),
  public.ckq_confirm_my_game_wallet_link(uuid),public.ckq_my_game_wallets()
  from public,anon,authenticated,service_role;
grant execute on function public.ckq_prepare_verified_game_wallet_link(uuid,uuid,uuid) to service_role;
grant execute on function public.ckq_confirm_my_game_wallet_link(uuid),public.ckq_my_game_wallets() to authenticated;
