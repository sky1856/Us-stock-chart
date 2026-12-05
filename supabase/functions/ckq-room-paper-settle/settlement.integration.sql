-- Integration fixture. Run only on an isolated local/staging DB after migrations.
begin;
do $$
declare
  a uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid();
  once uuid:=gen_random_uuid();
  buy jsonb;
  retry jsonb;
  sell jsonb;
  private_trade jsonb;
  old_count bigint;
  d date:=(statement_timestamp() at time zone 'UTC')::date;
  hash text:=repeat('b',64);
begin
  if has_function_privilege('anon','public.ckq_room_settle_paper_order(uuid,uuid,text,text,bigint,numeric,date,text,text,boolean)','execute')
     or has_function_privilege('authenticated','public.ckq_room_settle_paper_order(uuid,uuid,text,text,bigint,numeric,date,text,text,boolean)','execute')
     or not has_function_privilege('service_role','public.ckq_room_settle_paper_order(uuid,uuid,text,text,bigint,numeric,date,text,text,boolean)','execute')
  then raise exception 'settlement grants unsafe'; end if;
  select count(*) into old_count from ckq_room_paper_private.fills;
  buy:=public.ckq_room_settle_paper_order(a,once,'QQQ','buy',20000,100,d,hash,'guest',true);
  retry:=public.ckq_room_settle_paper_order(a,once,'QQQ','buy',20000,110,d,hash,'guest',true);
  if buy<>retry or (buy->>'cash_cents')::int<>980000 or (buy->>'amount_cents')::int<>20000 then
    raise exception 'purchase or retry arithmetic failed'; end if;
  begin
    perform public.ckq_room_settle_paper_order(a,once,'QQQ','buy',20001,100,d,hash,'guest',true);
    raise exception 'request reuse accepted';
  exception when unique_violation then null; end;
  begin
    perform public.ckq_room_settle_paper_order(b,gen_random_uuid(),'QQQ','sell',1,100,d,hash,'guest',true);
    raise exception 'no-holding sale accepted';
  exception when raise_exception then
    if sqlerrm<>'insufficient_units' then raise; end if;
  end;
  sell:=public.ckq_room_settle_paper_order(a,gen_random_uuid(),'QQQ','sell',10000,120,d,hash,'guest',true);
  if (sell->>'cash_cents')::int<>992000 or (sell->>'realized_cents')::int<>2000
    then raise exception 'sale arithmetic failed'; end if;
  private_trade:=public.ckq_room_settle_paper_order(b,gen_random_uuid(),'QQQ','buy',10000,100,d,hash,'employee',false);
  if (private_trade->>'cash_cents')::int<>990000 or
     exists(select 1 from ckq_room_paper_private.fills where id=(private_trade->>'fill_id')::uuid) or
     (select count(*) from ckq_room_paper_private.fills)<>old_count+2 then
    raise exception 'opt-out, board count or wallet isolation failed'; end if;
  if not exists(select 1 from ckq_room_paper_private.fills where id=(sell->>'fill_id')::uuid and realized_pnl=20) then
    raise exception 'confirmed sale missing on board'; end if;
end;
$$;
rollback;
