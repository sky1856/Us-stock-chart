-- Run only against a disposable local/staging database after board migrations.
begin;
do $$
declare
  owner_id uuid:=gen_random_uuid();
  somebody uuid:=gen_random_uuid();
  first_id uuid:=gen_random_uuid();
  next_id uuid:=gen_random_uuid();
  side_ticker text:='RSTTEST';
  nonce uuid;
  again uuid;
  initial bigint;
  answer jsonb;
begin
  if has_function_privilege('anon','public.ckq_invest_board_confirm_reset(uuid,text)','EXECUTE') or
     has_table_privilege('authenticated','ckq_room_board_admin_private.release_state','UPDATE') or
     not has_function_privilege('authenticated','public.ckq_invest_board_confirm_reset(uuid,text)','EXECUTE') then
    raise exception 'unexpected reset permissions';
  end if;
  insert into auth.users(id,aud,role,email) values(owner_id,'authenticated','authenticated',owner_id::text||'@invalid.test');
  insert into ckq_room_board_admin_private.admins(user_id) values(owner_id);
  insert into ckq_room_paper_private.fills(id,market_date,recorded_at,origin,mode,role,ticker,side,currency,price,units,fee,source_hash)
    values(first_id,current_date,clock_timestamp()-interval '1 day','room_paper','room_live','guest',side_ticker,'buy','USD',10,1,0,repeat('a',64));
  select count(*) into initial from ckq_room_paper_private.fills;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated','is_anonymous',false)::text,true);
  if not public.ckq_invest_board_admin_status() then raise exception 'approved owner unavailable'; end if;
  nonce:=(public.ckq_invest_board_prepare_reset()->>'challenge')::uuid;
  if (select generation from ckq_room_board_admin_private.release_state where id)<>0 then
    raise exception 'prepare alone changed the public board'; end if;
  begin
    perform public.ckq_invest_board_confirm_reset(nonce,'잘못된 확인 문구');
    raise exception 'wrong phrase accepted';
  exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',somebody,'role','authenticated','is_anonymous',false)::text,true);
  if public.ckq_invest_board_admin_status() then raise exception 'non-admin appears authorized'; end if;
  begin
    perform public.ckq_invest_board_confirm_reset(nonce,'기록 초기화');
    raise exception 'non-admin executed';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated','is_anonymous',true)::text,true);
  if public.ckq_invest_board_admin_status() then raise exception 'anonymous claim accepted'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated','is_anonymous',false)::text,true);
  answer:=public.ckq_invest_board_confirm_reset(nonce,'기록 초기화');
  if answer->>'reset'<>'true' or (select count(*) from ckq_room_paper_private.fills)<>initial or
      not exists(select 1 from ckq_room_paper_private.fills where id=first_id) or
      jsonb_array_length(public.ckq_public_room_fills(60))<>0 then raise exception 'publication cut or raw preservation failed'; end if;
  begin
    perform public.ckq_invest_board_confirm_reset(nonce,'기록 초기화');
    raise exception 'challenge was reused';
  exception when invalid_parameter_value then null; end;
  insert into ckq_room_paper_private.fills(id,market_date,recorded_at,origin,mode,role,ticker,side,currency,price,units,fee,source_hash)
    values(next_id,current_date,clock_timestamp()+interval '1 microsecond','room_paper','room_live','guest',side_ticker,'buy','USD',20,1,0,repeat('a',64));
  if jsonb_array_length(public.ckq_public_room_fills(60))<>1 or
    (public.ckq_public_room_fills(60)->0->>'price')::numeric<>20 then raise exception 'new fill lost'; end if;
  again:=(public.ckq_invest_board_prepare_reset()->>'challenge')::uuid;
  update ckq_room_board_admin_private.reset_intents set expires_at=clock_timestamp()-interval '1 minute' where actor=owner_id;
  begin
    perform public.ckq_invest_board_confirm_reset(again,'기록 초기화');
    raise exception 'expired challenge accepted';
  exception when invalid_parameter_value then null; end;
  if (select count(*) from ckq_room_board_admin_private.reset_audit)<>1 then raise exception 'audit not exactly once'; end if;
end;
$$;
rollback;
