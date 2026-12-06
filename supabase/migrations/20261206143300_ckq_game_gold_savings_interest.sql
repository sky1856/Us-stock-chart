begin;
alter table ckq_game_round_private.device_bank_balances add column interest_day date not null default ((statement_timestamp() at time zone 'Asia/Seoul')::date);
alter table ckq_game_round_private.device_bank_receipts add column accepted_cents bigint check (accepted_cents between 1 and amount_cents);
create function ckq_game_round_private.savings_interest(p_deposited bigint,p_days integer)
returns table(end_deposit numeric,gross bigint,tax bigint) language plpgsql immutable strict set search_path to '' as $$
declare i integer;g bigint;t bigint;
begin
 end_deposit:=p_deposited;gross:=0;tax:=0;
 for i in 1..greatest(0,least(p_days,30)) loop
  g:=round(end_deposit*0.0002)::bigint;
  t:=round(g::numeric*0.154)::bigint;
  end_deposit:=end_deposit+g-t;gross:=gross+g;tax:=tax+t;
 end loop;
 return next;
end; $$;
revoke all on function ckq_game_round_private.savings_interest(bigint,integer) from public,anon,authenticated,service_role;
create or replace function ckq_game_round_private.device_bank_transfer(aid uuid,p_character_id uuid,p_action text,p_amount_cents bigint,p_request_id uuid,p_wallet_scope text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare game bigint;dep bigint;was text;was_amount bigint;accepted bigint;interest_at date;now_kst date;calc_deposit numeric;gross bigint:=0;tax bigint:=0;
 status text:='ok';applied boolean:=false;max_cents constant bigint:=9007199254740991;deposit_cap constant bigint:=5000000;
begin
 if p_action is null or p_action not in ('status','deposit','withdraw')
  or (p_action='status' and (p_amount_cents is not null or p_request_id is not null))
  or (p_action<>'status' and (p_amount_cents is null or p_amount_cents not between 1 and max_cents or p_request_id is null))
 then return jsonb_build_object('ok',false,'status','invalid_input');end if;
 select game_cents into game from ckq_replay_private.accounts where id=aid for update;
 if not found then return jsonb_build_object('ok',false,'status','invalid_session');end if;
 if game is null or game not between 0 and max_cents then return jsonb_build_object('ok',false,'status','balance_limit');end if;
 now_kst:=(clock_timestamp() at time zone 'Asia/Seoul')::date;
 select b.deposited_cents,b.interest_day into dep,interest_at from ckq_game_round_private.device_bank_balances b where b.account_id=aid;
 dep:=coalesce(dep,0);
 if interest_at<now_kst then
  select i.end_deposit,i.gross,i.tax into calc_deposit,gross,tax from ckq_game_round_private.savings_interest(dep,now_kst-interest_at) i;
  if calc_deposit>max_cents then return jsonb_build_object('ok',false,'status','balance_limit');end if;
  dep:=calc_deposit::bigint;
  update ckq_game_round_private.device_bank_balances set deposited_cents=dep,interest_day=now_kst where account_id=aid;
 end if;
 if p_action<>'status' then
  select r.action,r.amount_cents,coalesce(r.accepted_cents,r.amount_cents) into was,was_amount,accepted from ckq_game_round_private.device_bank_receipts r where r.account_id=aid and r.request_id=p_request_id;
  if found then
   if (was,was_amount) is distinct from (p_action,p_amount_cents) then status:='request_conflict';accepted:=null;end if;
  elsif p_action='deposit' and game<p_amount_cents then status:='insufficient_game_money';
  elsif p_action='deposit' and dep>=deposit_cap then status:='deposit_limit';
  elsif p_action='withdraw' and dep<p_amount_cents then status:='insufficient_deposit';
  elsif p_action='withdraw' and game>max_cents-p_amount_cents then status:='balance_limit';
  else
   if p_action='deposit' then accepted:=least(p_amount_cents,deposit_cap-dep);game:=game-accepted;dep:=dep+accepted;
   else accepted:=p_amount_cents;game:=game+accepted;dep:=dep-accepted;end if;
   update ckq_replay_private.accounts set game_cents=game where id=aid;
   insert into ckq_game_round_private.device_bank_balances(account_id,deposited_cents,interest_day) values(aid,dep,now_kst) on conflict(account_id) do update set deposited_cents=excluded.deposited_cents;
   insert into ckq_game_round_private.device_bank_receipts(account_id,request_id,action,amount_cents,accepted_cents) values(aid,p_request_id,p_action,p_amount_cents,accepted);
   applied:=true;
  end if;
 end if;
 return jsonb_build_object('ok',status='ok','status',status,'wallet_scope',p_wallet_scope,'character_id',p_character_id,'game_cents',game,'deposited_cents',dep,'applied',applied,'accepted_cents',accepted,'interest_gross_cents',gross,'interest_tax_cents',tax);
end; $$;
revoke all on function ckq_game_round_private.device_bank_transfer(uuid,uuid,text,bigint,uuid,text) from public,anon,authenticated,service_role;
commit;