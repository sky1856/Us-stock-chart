-- A new, authenticated game character and its empty, dedicated game wallet
-- commit together. This does not claim a legacy name or move legacy cash.
create table ckq_game_round_private.character_creation_requests (
  owner_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  character_id uuid unique not null references ckq_room_paper_private.character_bindings(character_id) on delete cascade,
  primary key(owner_id,request_id)
);
alter table ckq_game_round_private.character_creation_requests enable row level security;
revoke all on table ckq_game_round_private.character_creation_requests from public,anon,authenticated,service_role;

create function public.ckq_create_my_game_character(p_display_name text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  who text := btrim(p_display_name);
  k text;
  cid uuid;
  wid uuid;
  saved_key text;
begin
  if uid is null then return jsonb_build_object('status','sign_in_required'); end if;
  if p_request_id is null or who is null or char_length(who) not between 1 and 40 or who ~ '[[:cntrl:]<>&]' then
    return jsonb_build_object('status','invalid_name');
  end if;
  k := ckq_room_paper_private.character_name_key(who);
  if k is null or char_length(k) not between 1 and 40 or left(k,2)='__' or k = any(array[
       '박지훈','박지훈회장','초코','수석고문','운영팀장','개발팀장','디자이너','qa팀장','닷'
     ]) then return jsonb_build_object('status','name_unavailable'); end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 867261));
  select c.character_id,c.name_key into cid,saved_key
    from ckq_game_round_private.character_creation_requests r
    join ckq_room_paper_private.character_bindings c using(character_id)
    where r.owner_id=uid and c.owner_id=uid and r.request_id=p_request_id;
  if found then
    if k<>saved_key then return jsonb_build_object('status','request_conflict'); end if;
    return jsonb_build_object('status','linked','character_id',cid);
  end if;
  if public.ckq_character_name_in_use(who) then return jsonb_build_object('status','name_unavailable'); end if;
  insert into ckq_room_paper_private.character_bindings(owner_id,display_name)
    values(uid,who) on conflict(name_key) do nothing returning character_id into cid;
  if cid is null then return jsonb_build_object('status','name_unavailable'); end if;
  wid := gen_random_uuid();
  insert into ckq_replay_private.accounts(id,game_cents) values(wid,0);
  insert into ckq_game_round_private.wallet_bindings(character_id,game_account_id) values(cid,wid);
  insert into ckq_game_round_private.character_creation_requests(owner_id,request_id,character_id)
    values(uid,p_request_id,cid);
  return jsonb_build_object('status','linked','character_id',cid);
end;
$$;
revoke all on function public.ckq_create_my_game_character(text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ckq_create_my_game_character(text,uuid) to authenticated;
