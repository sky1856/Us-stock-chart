-- Existing guest and fixed HQ staff accounts share precisely one KST attendance rule.
-- No rewards are claimed by this deployment. No public-browser access to staff actions.
create function ckq_game_round_private.attendance_core(p_account uuid,p_claim boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  prior ckq_game_round_private.device_attendance%rowtype;
  the_day date := (statement_timestamp() at time zone 'Asia/Seoul')::date;
  balance bigint;
  n integer := 0;
  best_n integer := 0;
  paid bigint := 0;
  done boolean := false;
  cents bigint[] := array[2000,3000,5000,6000,8000,10000,14000];
begin
  if p_claim is true then
    select game_cents into strict balance from ckq_replay_private.accounts
      where id=p_account for update;
  else
    select game_cents into strict balance from ckq_replay_private.accounts where id=p_account;
  end if;
  select * into prior from ckq_game_round_private.device_attendance
    where account_id=p_account and kst_day<=the_day order by kst_day desc limit 1;
  if found then
    best_n:=prior.best;
    done:=prior.kst_day=the_day;
    if prior.kst_day>=the_day-1 then n:=prior.streak; end if;
  end if;
  if p_claim is true and not done then
    n:=n+1;
    best_n:=greatest(best_n,n);
    paid:=cents[(n-1)%7+1];
    insert into ckq_game_round_private.device_attendance values(p_account,the_day,n,best_n,paid);
    update ckq_replay_private.accounts set game_cents=game_cents+paid where id=p_account returning game_cents into strict balance;
    done:=true;
  end if;
  return jsonb_build_object('status','attendance','day',the_day,'done',done,'streak',n,'best',best_n,
    'reward_cents',paid,'next_cents',cents[n%7+1],'game_cents',balance);
end;
$$;
revoke all on function ckq_game_round_private.attendance_core(uuid,boolean) from public,anon,authenticated,service_role;

create or replace function public.ckq_device_guest_attendance(p_device_hash text,p_character_id uuid,p_claim boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare account uuid;
begin
  select game_account_id into account from ckq_game_round_private.device_guest_wallets
    where device_hash=p_device_hash and character_id=p_character_id for share;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  return ckq_game_round_private.attendance_core(account,p_claim)
    || jsonb_build_object('character_id',p_character_id);
end;
$$;
revoke all on function public.ckq_device_guest_attendance(text,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.ckq_device_guest_attendance(text,uuid,boolean) to service_role;

create function public.ckq_hq_staff_attendance(p_staff text,p_claim boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare account uuid;
begin
  select game_account_id into account from ckq_game_round_private.hq_staff_wallet_bindings
    where staff_key=p_staff for share;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  return ckq_game_round_private.attendance_core(account,p_claim);
end;
$$;
revoke all on function public.ckq_hq_staff_attendance(text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.ckq_hq_staff_attendance(text,boolean) to service_role;
