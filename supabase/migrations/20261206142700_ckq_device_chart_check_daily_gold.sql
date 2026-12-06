begin;
create table ckq_game_round_private.device_chart_check (
 account_id uuid not null references ckq_replay_private.accounts(id) on delete cascade,
 kst_day date not null, claimed boolean not null default false, primary key(account_id,kst_day)
);
alter table ckq_game_round_private.device_chart_check enable row level security;
revoke all on table ckq_game_round_private.device_chart_check from public,anon,authenticated,service_role;
create function public.ckq_device_chart_check(p_device_hash text,p_character_id uuid,p_claim boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare aid uuid; d date:=(statement_timestamp() at time zone 'Asia/Seoul')::date; bal bigint; done boolean:=false; applied boolean:=false;
begin
 if p_claim is null then return jsonb_build_object('status','invalid_input');end if;
 select game_account_id into aid from ckq_game_round_private.device_guest_wallets where device_hash=p_device_hash and character_id=p_character_id;
 if aid is null then return jsonb_build_object('status','invalid_session');end if;
 select game_cents into bal from ckq_replay_private.accounts where id=aid for update;
 if not found then return jsonb_build_object('status','invalid_session');end if;
 if not p_claim then
  insert into ckq_game_round_private.device_chart_check(account_id,kst_day) values(aid,d)
    on conflict(account_id,kst_day) do nothing;
 end if;
 select claimed into done from ckq_game_round_private.device_chart_check where account_id=aid and kst_day=d;
 if not found then return jsonb_build_object('status','check_required');end if;
 if p_claim and not done then
  update ckq_game_round_private.device_chart_check set claimed=true where account_id=aid and kst_day=d;
  update ckq_replay_private.accounts set game_cents=game_cents+3000 where id=aid returning game_cents into strict bal;
  applied:=true;done:=true;
 end if;
 return jsonb_build_object('status','chart_check','character_id',p_character_id,'day',d,'game_cents',bal,'claimed',done,'reward_cents',3000,'applied',applied);
end; $$;
revoke all on function public.ckq_device_chart_check(text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.ckq_device_chart_check(text,uuid,boolean) to service_role;
commit;