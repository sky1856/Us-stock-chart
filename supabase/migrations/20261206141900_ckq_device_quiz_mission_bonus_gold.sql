begin;
create table ckq_game_round_private.device_quiz_mission_bonus (
 account_id uuid not null references ckq_replay_private.accounts(id) on delete cascade,
 kst_day date not null, primary key(account_id,kst_day)
);
alter table ckq_game_round_private.device_quiz_mission_bonus enable row level security;
revoke all on table ckq_game_round_private.device_quiz_mission_bonus from public,anon,authenticated,service_role;
create function public.ckq_device_quiz_mission_bonus(p_device_hash text,p_character_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare aid uuid; d date:=(statement_timestamp() at time zone 'Asia/Seoul')::date; bal bigint; inserted boolean; reward constant bigint:=3500;
begin
 select game_account_id into aid from ckq_game_round_private.device_guest_wallets where device_hash=p_device_hash and character_id=p_character_id;
 if aid is null then return jsonb_build_object('status','invalid_session');end if;
 select game_cents into bal from ckq_replay_private.accounts where id=aid for update;
 if not found then return jsonb_build_object('status','invalid_session');end if;
 if not exists(select 1 from ckq_game_round_private.device_quiz_attempts where account_id=aid and kst_day=d and answer is not null)
 then return jsonb_build_object('status','quiz_required');end if;
 insert into ckq_game_round_private.device_quiz_mission_bonus(account_id,kst_day) values(aid,d)
 on conflict (account_id,kst_day) do nothing;
 inserted:=found;
 if inserted then
  update ckq_replay_private.accounts set game_cents=game_cents+reward where id=aid returning game_cents into strict bal;
 end if;
 return jsonb_build_object('status','mission_bonus','character_id',p_character_id,'day',d,'game_cents',bal,'reward_cents',reward,'applied',inserted);
end; $$;
revoke all on function public.ckq_device_quiz_mission_bonus(text,uuid) from public,anon,authenticated;
grant execute on function public.ckq_device_quiz_mission_bonus(text,uuid) to service_role;
commit;