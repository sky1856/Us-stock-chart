-- New guest enrollment only. Private, unguessable device credential; no legacy wallet claim.
create table ckq_game_round_private.device_guest_wallets (
  character_id uuid primary key default gen_random_uuid(),
  display_name text not null,
  name_key text generated always as (ckq_room_paper_private.character_name_key(display_name)) stored unique,
  device_hash text not null unique check (device_hash ~ '^[a-f0-9]{64}$'),
  game_account_id uuid not null unique references ckq_replay_private.accounts(id),
  created_at timestamptz not null default statement_timestamp(),
  check (char_length(display_name) between 2 and 5 and char_length(name_key) between 2 and 5)
);
alter table ckq_game_round_private.device_guest_wallets enable row level security;
revoke all on table ckq_game_round_private.device_guest_wallets from public,anon,authenticated,service_role;
create index ckq_device_guest_wallets_created on ckq_game_round_private.device_guest_wallets(created_at);

-- Serialize same-name creation even across legacy-auth and new device-key registries.
create function ckq_game_round_private.guard_registered_name()
returns trigger language plpgsql security definer set search_path='' as $$
declare k text := ckq_room_paper_private.character_name_key(new.display_name);
begin
  perform pg_advisory_xact_lock(hashtextextended(k,912024));
  if exists(select 1 from ckq_game_round_private.device_guest_wallets where name_key=k) then
    raise unique_violation using message='name already registered';
  end if;
  return new;
end;
$$;
revoke all on function ckq_game_round_private.guard_registered_name() from public,anon,authenticated,service_role;
create trigger ckq_guard_registered_name before insert or update of display_name
  on ckq_room_paper_private.character_bindings for each row execute function ckq_game_round_private.guard_registered_name();

create or replace function public.ckq_character_name_in_use(p_display_name text)
returns boolean language sql stable security definer set search_path='' as $$
  with candidate as (
    select ckq_room_paper_private.character_name_key(p_display_name) as key
    where char_length(p_display_name) between 1 and 40
  )
  select coalesce((select key='' or exists (
    select 1 from ckq_room_paper_private.character_bindings where name_key=candidate.key
  ) or exists (
    select 1 from ckq_game_round_private.device_guest_wallets where name_key=candidate.key
  ) or exists (
    select 1 from public.hq_wallets
    where ckq_room_paper_private.character_name_key(name)=candidate.key
  ) from candidate), true)
$$;
revoke all on function public.ckq_character_name_in_use(text) from public,service_role;
grant execute on function public.ckq_character_name_in_use(text) to anon,authenticated;

create function public.ckq_device_guest_wallet(p_device_hash text,p_create_name text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who text := btrim(p_create_name);
  k text;
  wallet_id uuid;
  rec ckq_game_round_private.device_guest_wallets%rowtype;
  balance bigint;
begin
  if p_device_hash is null or p_device_hash !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('status','unavailable');
  end if;
  if p_create_name is not null then
    if char_length(who) not between 2 and 5 or who ~ '[[:cntrl:]<>&]' then
      return jsonb_build_object('status','invalid_name');
    end if;
    k := ckq_room_paper_private.character_name_key(who);
    if char_length(k) not between 2 and 5 or left(k,2)='__'
      or k ~ '(박지훈|초코|관리자|회장|대표|운영진|임직원|시스템|ai팀|에이아이)'
      or k = any(array['ai','admin','system','수석고문','운영팀장','개발팀장','디자이너','qa팀장','닷','닷(gpt)']) then
      return jsonb_build_object('status','name_unavailable');
    end if;
    perform pg_advisory_xact_lock(612061,1147);
  end if;
  select g.* into rec from ckq_game_round_private.device_guest_wallets g where g.device_hash=p_device_hash;
  if found then
    if k is not null and k<>rec.name_key then return jsonb_build_object('status','device_already_bound'); end if;
    select a.game_cents into balance from ckq_replay_private.accounts a where a.id=rec.game_account_id;
    return jsonb_build_object('status','linked','character_id',rec.character_id,'display_name',rec.display_name,'game_cents',balance);
  end if;
  if p_create_name is null then return jsonb_build_object('status','unavailable'); end if;
  if (select count(*) from ckq_game_round_private.device_guest_wallets where created_at>statement_timestamp()-interval '1 minute') >= 20 then
    return jsonb_build_object('status','try_again');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(k,912024));
  if public.ckq_character_name_in_use(who) then return jsonb_build_object('status','name_unavailable'); end if;
  wallet_id := gen_random_uuid();
  insert into ckq_replay_private.accounts(id,game_cents) values(wallet_id,0);
  insert into ckq_game_round_private.device_guest_wallets(display_name,device_hash,game_account_id)
    values(who,p_device_hash,wallet_id) returning * into rec;
  return jsonb_build_object('status','linked','character_id',rec.character_id,'display_name',rec.display_name,'game_cents',0);
end;
$$;
revoke all on function public.ckq_device_guest_wallet(text,text) from public,anon,authenticated,service_role;
grant execute on function public.ckq_device_guest_wallet(text,text) to service_role;
