begin;
create function ckq_game_round_private.device_bank_transfer(aid uuid,p_character_id uuid,p_action text,p_amount_cents bigint,p_request_id uuid,p_wallet_scope text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare game bigint; dep bigint; was text; was_amount bigint; status text:='ok'; applied boolean:=false; max_cents constant bigint:=9007199254740991;
begin
 if p_action is null or p_action not in ('status','deposit','withdraw') or (p_action='status' and (p_amount_cents is not null or p_request_id is not null)) or (p_action<>'status' and (p_amount_cents is null or p_amount_cents not between 1 and max_cents or p_request_id is null)) then return jsonb_build_object('ok',false,'status','invalid_input'); end if;
 select game_cents into game from ckq_replay_private.accounts where id=aid for update;
 if not found then return jsonb_build_object('ok',false,'status','invalid_session'); end if;
 if game is null or game not between 0 and max_cents then return jsonb_build_object('ok',false,'status','balance_limit'); end if;
 select deposited_cents into dep from ckq_game_round_private.device_bank_balances where account_id=aid;
 dep:=coalesce(dep,0);
 if p_action<>'status' then
  select r.action,r.amount_cents into was,was_amount from ckq_game_round_private.device_bank_receipts r where r.account_id=aid and r.request_id=p_request_id;
  if found then
   if (was,was_amount) is distinct from (p_action,p_amount_cents) then status:='request_conflict'; end if;
  elsif p_action='deposit' and game<p_amount_cents then status:='insufficient_game_money';
  elsif p_action='withdraw' and dep<p_amount_cents then status:='insufficient_deposit';
  elsif (p_action='deposit' and dep>max_cents-p_amount_cents) or (p_action='withdraw' and game>max_cents-p_amount_cents) then status:='balance_limit';
  else
   if p_action='deposit' then game:=game-p_amount_cents; dep:=dep+p_amount_cents; else game:=game+p_amount_cents; dep:=dep-p_amount_cents; end if;
   update ckq_replay_private.accounts set game_cents=game where id=aid;
   insert into ckq_game_round_private.device_bank_balances(account_id,deposited_cents) values(aid,dep) on conflict(account_id) do update set deposited_cents=excluded.deposited_cents;
   insert into ckq_game_round_private.device_bank_receipts(account_id,request_id,action,amount_cents) values(aid,p_request_id,p_action,p_amount_cents);
   applied:=true;
  end if;
 end if;
 return jsonb_build_object('ok',status='ok','status',status,'wallet_scope',p_wallet_scope,'character_id',p_character_id,'game_cents',game,'deposited_cents',dep,'applied',applied);
end; $$;

revoke all on function ckq_game_round_private.device_bank_transfer(uuid,uuid,text,bigint,uuid,text) from public,anon,authenticated,service_role;
create or replace function public.ckq_device_bank(p_device_hash text,p_character_id uuid,p_action text,p_amount_cents bigint default null,p_request_id uuid default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare aid uuid;
begin
 select g.game_account_id into aid from ckq_game_round_private.device_guest_wallets g where g.device_hash=p_device_hash and g.character_id=p_character_id and not exists(select 1 from ckq_game_round_private.admin_blind_wallet a where a.account_id=g.game_account_id);
 if aid is null then return jsonb_build_object('ok',false,'status','invalid_session'); end if;
 return ckq_game_round_private.device_bank_transfer(aid,p_character_id,p_action,p_amount_cents,p_request_id,'guest');
end; $$;
revoke all on function public.ckq_device_bank(text,uuid,text,bigint,uuid) from public,anon,authenticated;
grant execute on function public.ckq_device_bank(text,uuid,text,bigint,uuid) to service_role;
create function public.ckq_admin_device_bank(p_device_hash text,p_character_id uuid,p_action text,p_amount_cents bigint default null,p_request_id uuid default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare aid uuid;
begin
 select a.account_id into aid from ckq_game_round_private.admin_blind_wallet a where a.slot='admin_pilot' and a.device_hash=p_device_hash and a.character_id=p_character_id and a.account_id is not null and not exists(select 1 from ckq_game_round_private.device_guest_wallets g where g.game_account_id=a.account_id);
 if aid is null then return jsonb_build_object('ok',false,'status','invalid_session'); end if;
 return ckq_game_round_private.device_bank_transfer(aid,p_character_id,p_action,p_amount_cents,p_request_id,'admin');
end; $$;
revoke all on function public.ckq_admin_device_bank(text,uuid,text,bigint,uuid) from public,anon,authenticated;
grant execute on function public.ckq_admin_device_bank(text,uuid,text,bigint,uuid) to service_role;
CREATE OR REPLACE FUNCTION public.ckq_admin_blind_add_test_gold(p_device_hash text, p_character uuid, p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  acct uuid; bal bigint; quota jsonb; add_amount constant bigint:=100000000;
begin
  if p_request is null then return jsonb_build_object('status','not_authorized');end if;
  select account_id into acct from ckq_game_round_private.admin_blind_wallet
    where device_hash=p_device_hash and character_id=p_character;
  if acct is null then return jsonb_build_object('status','not_authorized');end if;
  select game_cents into strict bal from ckq_replay_private.accounts where id=acct for update;
  quota:=ckq_game_round_private.use_paper_buy_budget(acct,null,null);
  if not exists(select 1 from ckq_game_round_private.admin_blind_credit_receipts where account_id=acct and request_id=p_request) then
   if bal+coalesce((select deposited_cents from ckq_game_round_private.device_bank_balances where account_id=acct),0)>100000000000-add_amount then return jsonb_build_object('status','balance_limit');end if;
   insert into ckq_game_round_private.admin_blind_credit_receipts(account_id,request_id) values(acct,p_request);
   update ckq_replay_private.accounts set game_cents=game_cents+add_amount where id=acct returning game_cents into strict bal;
  end if;
  return jsonb_build_object('status','credited','character_id',p_character,'game_cents',bal,
   'cap_cents',quota->'cap_cents','remaining_cents',quota->'remaining_cents');
end;
$function$;
commit;