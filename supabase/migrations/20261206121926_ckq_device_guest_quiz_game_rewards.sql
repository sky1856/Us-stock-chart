-- Uses the same canonical game_cents balance already used by guest attendance.
create table ckq_game_round_private.quiz_question_bank(
  quiz_id uuid primary key default gen_random_uuid(),
  blind jsonb not null,
  result jsonb not null,
  correct smallint not null check (correct between 0 and 2),
  unique (result)
);
create table ckq_game_round_private.device_quiz_attempts(
  account_id uuid not null references ckq_replay_private.accounts(id) on delete cascade,
  kst_day date not null,
  quiz_id uuid not null references ckq_game_round_private.quiz_question_bank(quiz_id),
  answer smallint check (answer between 0 and 2),
  reward_cents integer not null default 0 check (reward_cents in (0,1500,6000)),
  primary key(account_id,kst_day)
);
alter table ckq_game_round_private.quiz_question_bank enable row level security;
alter table ckq_game_round_private.device_quiz_attempts enable row level security;
revoke all on table ckq_game_round_private.quiz_question_bank,ckq_game_round_private.device_quiz_attempts
  from public,anon,authenticated,service_role;

create function public.ckq_device_guest_quiz(p_device_hash text,p_character_id uuid,p_day date,p_quiz_id uuid,p_answer smallint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  account uuid;
  d date:=(statement_timestamp() at time zone 'Asia/Seoul')::date;
  a ckq_game_round_private.device_quiz_attempts%rowtype;
  q ckq_game_round_private.quiz_question_bank%rowtype;
  balance bigint;
  changed boolean:=false;
begin
  if (p_answer is null and (p_day is not null or p_quiz_id is not null)) or
     (p_answer is not null and (p_day is distinct from d or p_quiz_id is null or p_answer not between 0 and 2)) then
    return jsonb_build_object('status','stale_or_invalid');
  end if;
  select game_account_id into account from ckq_game_round_private.device_guest_wallets
    where device_hash=p_device_hash and character_id=p_character_id;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  select game_cents into strict balance from ckq_replay_private.accounts where id=account for update;
  select * into a from ckq_game_round_private.device_quiz_attempts where account_id=account and kst_day=d;
  if not found then
    if p_answer is not null then return jsonb_build_object('status','stale_or_invalid'); end if;
    select b.* into q from ckq_game_round_private.quiz_question_bank b
      where not exists(select 1 from ckq_game_round_private.device_quiz_attempts h
         where h.account_id=account and h.quiz_id=b.quiz_id and h.kst_day>=d-14)
      order by random() limit 1;
    if not found then return jsonb_build_object('status','unavailable'); end if;
    insert into ckq_game_round_private.device_quiz_attempts(account_id,kst_day,quiz_id)
      values(account,d,q.quiz_id) returning * into a;
  else
    select * into strict q from ckq_game_round_private.quiz_question_bank where quiz_id=a.quiz_id;
  end if;
  if p_answer is not null then
    if p_quiz_id is distinct from a.quiz_id then return jsonb_build_object('status','stale_or_invalid'); end if;
    if a.answer is null then
      update ckq_game_round_private.device_quiz_attempts set answer=p_answer,
        reward_cents=case when p_answer=q.correct then 6000 else 1500 end
        where account_id=account and kst_day=d returning * into a;
      update ckq_replay_private.accounts set game_cents=game_cents+a.reward_cents
        where id=account returning game_cents into strict balance;
      changed:=true;
    end if;
  end if;
  return jsonb_build_object('status','quiz','day',d,'quiz_id',a.quiz_id,'character_id',p_character_id,
    'chart',case when a.answer is null then q.blind else q.blind || q.result || jsonb_build_object('a',q.correct) end,
    'answer',a.answer,'reward_cents',a.reward_cents,'applied',changed,'game_cents',balance);
end;
$$;
revoke all on function public.ckq_device_guest_quiz(text,uuid,date,uuid,smallint) from public,anon,authenticated,service_role;
grant execute on function public.ckq_device_guest_quiz(text,uuid,date,uuid,smallint) to service_role;
