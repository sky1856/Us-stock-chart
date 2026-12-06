-- Verified character registry for the independent paper-investment ledger.
-- No automatic ownership claims; never infer identity from public names or device-local slots.
create function ckq_room_paper_private.character_name_key(p_name text)
returns text language sql immutable strict set search_path='' as $$
  select pg_catalog.lower(pg_catalog.regexp_replace(
    normalize(p_name, NFKC),
    '[[:space:]' || U&'\200B\200C\200D\2060\FEFF' || ']+','','g'))
$$;
create table ckq_room_paper_private.character_bindings (
  character_id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  name_key text generated always as
    (ckq_room_paper_private.character_name_key(display_name)) stored not null,
  created_at timestamptz not null default statement_timestamp(),
  constraint ckq_unique_character_name unique (name_key),
  constraint ckq_valid_character_name_key check (char_length(name_key) between 1 and 40)
);
alter table ckq_room_paper_private.character_bindings enable row level security;
alter table ckq_room_paper_private.settlement_wallets add constraint ckq_invest_verified_character
  foreign key (actor_id) references ckq_room_paper_private.character_bindings(character_id) on delete cascade;
revoke all on table ckq_room_paper_private.character_bindings from public, anon, authenticated, service_role;
revoke all on function ckq_room_paper_private.character_name_key(text) from public, anon, authenticated, service_role;

create function public.ckq_my_character_investment(p_character_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('character_id', c.character_id,
    'funded', w.actor_id is not null,'cash_cents',w.cash_cents,'realized_cents',w.realized_cents)
  from ckq_room_paper_private.character_bindings c
  left join ckq_room_paper_private.settlement_wallets w on w.actor_id=c.character_id
  where c.owner_id=auth.uid() and c.character_id=p_character_id
$$;
revoke all on function public.ckq_my_character_investment(uuid) from public, anon, service_role;
grant execute on function public.ckq_my_character_investment(uuid) to authenticated;

-- Existing public leaderboard names also count as taken during the rollout.
-- This lookup is not a reservation or an ownership claim.
create function public.ckq_character_name_in_use(p_display_name text)
returns boolean language sql stable security definer set search_path='' as $$
  with candidate as (
    select ckq_room_paper_private.character_name_key(p_display_name) as key
    where char_length(p_display_name) between 1 and 40
  )
  select coalesce((select key='' or exists (
    select 1 from ckq_room_paper_private.character_bindings where name_key=candidate.key
  ) or exists (
    select 1 from public.hq_wallets
    where ckq_room_paper_private.character_name_key(name)=candidate.key
  ) from candidate), true)
$$;
revoke all on function public.ckq_character_name_in_use(text) from public, service_role;
grant execute on function public.ckq_character_name_in_use(text) to anon, authenticated;
