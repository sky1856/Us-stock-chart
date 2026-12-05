-- Run only against a disposable local DB named ckq_replay_test with both migrations installed.
begin;
do $test$
declare
  a constant uuid := '00000000-0000-4000-8000-000000000001';
  b constant uuid := '00000000-0000-4000-8000-000000000002';
  c constant uuid := '00000000-0000-4000-8000-000000000003';
  s constant uuid := '00000000-0000-4000-8000-000000000010';
  paid constant uuid := '00000000-0000-4000-8000-000000000011';
  pending constant uuid := '00000000-0000-4000-8000-000000000012';
  poor constant uuid := '00000000-0000-4000-8000-000000000013';
  result jsonb;
begin
  if current_database() <> 'ckq_replay_test' then raise exception 'Disposable test database required'; end if;
  if has_function_privilege('anon','public.ckq_replay_buy_first(uuid,uuid,text)','EXECUTE')
    or has_function_privilege('authenticated','public.ckq_replay_buy_first(uuid,uuid,text)','EXECUTE')
    or has_function_privilege('anon','public.ckq_replay_shop_state(uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.ckq_replay_shop_state(uuid)','EXECUTE')
    or not has_function_privilege('service_role','public.ckq_replay_buy_first(uuid,uuid,text)','EXECUTE')
    or not has_function_privilege('service_role','public.ckq_replay_shop_state(uuid)','EXECUTE') then
    raise exception 'Unexpected grant';
  end if;
  insert into ckq_replay_private.accounts(id,game_cents) values (a,20000),(b,20000),(c,13000);
  insert into ckq_replay_private.settlements (run_id,account_id,season_id,stake_cents,due_at,verified_credit_cents,paid_at)
  values (paid,a,s,1000,now()-interval '1 day',20000,now()),
         (pending,b,s,1000,now()+interval '1 day',null,null),
         (poor,c,s,1000,now()-interval '1 day',13000,now());
  if (public.ckq_replay_buy_first(a,paid,'acc:unknown')->>'status') is distinct from 'invalid_request' then raise exception 'Unlisted SKU accepted'; end if;
  if (public.ckq_replay_buy_first(b,paid,'acc:sun')->>'status') is distinct from 'no_verified_reward' then raise exception 'Foreign settlement accepted'; end if;
  if (public.ckq_replay_buy_first(b,pending,'acc:sun')->>'status') is distinct from 'no_verified_reward' then raise exception 'Unpaid run accepted'; end if;
  if (public.ckq_replay_buy_first(c,poor,'acc:sun')->>'status') is distinct from 'insufficient_game_balance' then raise exception 'Unfunded debit'; end if;
  result := public.ckq_replay_buy_first(a,paid,'acc:sun');
  if result is distinct from '{"status":"purchased","sku":"acc:sun","game_cents":6000}'::jsonb then raise exception 'Bad first purchase: %',result; end if;
  result := public.ckq_replay_buy_first(a,paid,'acc:sun');
  if result is distinct from '{"status":"already_owned","sku":"acc:sun","game_cents":6000}'::jsonb then raise exception 'Duplicate charged: %',result; end if;
  result := public.ckq_replay_shop_state(a);
  if result is distinct from '{"game_cents":6000,"owned":["acc:sun"]}'::jsonb then raise exception 'Bad inventory: %',result; end if;
  if (public.ckq_replay_shop_state(b)->>'game_cents') is distinct from '20000'
    or (public.ckq_replay_shop_state(c)->>'game_cents') is distinct from '13000' then raise exception 'Unsuccessful purchase changed balance'; end if;
end;
$test$;
rollback;