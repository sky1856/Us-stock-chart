begin;
create table ckq_game_round_private.device_bank_balances(account_id uuid primary key references ckq_replay_private.accounts(id) on delete cascade, deposited_cents bigint not null check(deposited_cents between 0 and 9007199254740991));
create table ckq_game_round_private.device_bank_receipts(account_id uuid not null references ckq_replay_private.accounts(id) on delete cascade, request_id uuid not null, action text not null check(action in ('deposit','withdraw')), amount_cents bigint not null check(amount_cents between 1 and 9007199254740991), primary key(account_id,request_id));
alter table ckq_game_round_private.device_bank_balances enable row level security;
alter table ckq_game_round_private.device_bank_receipts enable row level security;
revoke all on ckq_game_round_private.device_bank_balances, ckq_game_round_private.device_bank_receipts from public, anon, authenticated;
create function public.ckq_device_bank(p_device_hash text,p_character_id uuid,p_action text,p_amount_cents bigint default null,p_request_id uuid default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare aid uuid; game bigint; dep bigint; was text; was_amount bigint; status text:='ok'; applied boolean:=false; max_cents constant bigint:=9007199254740991;
begin
 if p_action is null or p_action not in ('status','deposit','withdraw') or (p_action='status' and (p_amount_cents is not null or p_request_id is not null)) or (p_action<>'status' and (p_amount_cents is null or p_amount_cents not between 1 and max_cents or p_request_id is null)) then return jsonb_build_object('ok',false,'status','invalid_input'); end if;
 select game_account_id into aid from ckq_game_round_private.device_guest_wallets where device_hash=p_device_hash and character_id=p_character_id;
 if not found then return jsonb_build_object('ok',false,'status','invalid_session'); end if;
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
 return jsonb_build_object('ok',status='ok','status',status,'character_id',p_character_id,'game_cents',game,'deposited_cents',dep,'applied',applied);
end; $$;
revoke execute on function public.ckq_device_bank(text,uuid,text,bigint,uuid) from public, anon, authenticated;
grant execute on function public.ckq_device_bank(text,uuid,text,bigint,uuid) to service_role;
commit;