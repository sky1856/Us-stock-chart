-- Server-authoritative daily attendance; credits only the device guest's G account.
create table ckq_game_round_private.device_attendance (
  account_id uuid not null references ckq_replay_private.accounts(id) on delete cascade,
  kst_day date not null,
  streak integer not null check(streak > 0),
  best integer not null check(best >= streak),
  reward_cents bigint not null check(reward_cents in (2000,3000,5000,6000,8000,10000,14000)),
  primary key(account_id,kst_day)
);
alter table ckq_game_round_private.device_attendance enable row level security;
revoke all on table ckq_game_round_private.device_attendance from public,anon,authenticated,service_role;

create function public.ckq_device_guest_attendance(p_device_hash text,p_character_id uuid,p_claim boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  g ckq_game_round_private.device_guest_wallets%rowtype;
  prior ckq_game_round_private.device_attendance%rowtype;
  the_day date := (statement_timestamp() at time zone 'Asia/Seoul')::date;
  balance bigint;
  n integer := 0;
  best_n integer := 0;
  paid bigint := 0;
  done boolean := false;
  cents bigint[] := array[2000,3000,5000,6000,8000,10000,14000];
begin
  select * into g from ckq_game_round_private.device_guest_wallets
    where device_hash=p_device_hash and character_id=p_character_id;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  if p_claim is true then
    select game_cents into strict balance from ckq_replay_private.accounts
      where id=g.game_account_id for update;
  else
    select game_cents into strict balance from ckq_replay_private.accounts where id=g.game_account_id;
  end if;
  select * into prior from ckq_game_round_private.device_attendance
    where account_id=g.game_account_id and kst_day<=the_day order by kst_day desc limit 1;
  if found then
    best_n:=prior.best;
    done:=prior.kst_day=the_day;
    if prior.kst_day>=the_day-1 then n:=prior.streak; end if;
  end if;
  if p_claim is true and not done then
    n:=n+1;
    best_n:=greatest(best_n,n);
    paid:=cents[(n-1)%7+1];
    insert into ckq_game_round_private.device_attendance values(g.game_account_id,the_day,n,best_n,paid);
    update ckq_replay_private.accounts set game_cents=game_cents+paid where id=g.game_account_id returning game_cents into strict balance;
    done:=true;
  end if;
  return jsonb_build_object('status','attendance','day',the_day,'done',done,'streak',n,'best',best_n,
    'reward_cents',paid,'next_cents',cents[n%7+1],'game_cents',balance,'character_id',g.character_id);
end;
$$;
revoke all on function public.ckq_device_guest_attendance(text,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.ckq_device_guest_attendance(text,uuid,boolean) to service_role;
