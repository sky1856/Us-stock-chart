create role anon; create role authenticated; create role service_role;
create schema ckq_room_paper_private;
create table ckq_room_paper_private.fills(
 id uuid primary key,market_date date not null,recorded_at timestamptz not null default statement_timestamp(),
 origin text not null check(origin='room_paper'),mode text not null check(mode in('room_live','room_replay')),
 role text not null check(role in ('employee','guest','ai_crew','dot_sim')),run_id uuid,
 source_hash text not null check(source_hash ~ '^[a-f0-9]{64}$'),ticker text not null check(ticker ~ '^[A-Z0-9.-]{1,15}$'),
 side text not null check(side in('buy','sell')),currency text not null check(currency in ('USD','KRW','USDT')),
 price numeric not null check(price>0),units numeric not null check(units>0),fee numeric not null check(fee>=0),
 realized_pnl numeric,check(mode<>'room_replay' or run_id is not null),
 check(side='sell' or realized_pnl is null),check(role<>'dot_sim' or mode='room_replay')
);
alter table ckq_room_paper_private.fills enable row level security;
CREATE OR REPLACE FUNCTION public.ckq_room_record_fill(p jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n integer;
begin
  if p is null or jsonb_typeof(p)<>'object' or pg_column_size(p)>2048
    or (p->>'origin') is distinct from 'room_paper'
    or jsonb_typeof(p->'price') is distinct from 'number' or jsonb_typeof(p->'units') is distinct from 'number'
    or (p-array['id','market_date','origin','mode','role','run_id','source_hash','ticker','side','currency','price','units','fee','realized_pnl']) <> '{}'::jsonb
  then raise exception 'Invalid confirmed paper fill' using errcode='22023'; end if;
  insert into ckq_room_paper_private.fills(id,market_date,origin,mode,role,run_id,source_hash,ticker,side,currency,price,units,fee,realized_pnl)
  values ((p->>'id')::uuid,(p->>'market_date')::date,p->>'origin',p->>'mode',p->>'role',(p->>'run_id')::uuid,
    p->>'source_hash',p->>'ticker',p->>'side',p->>'currency',(p->>'price')::numeric,(p->>'units')::numeric,
    (p->>'fee')::numeric,(p->>'realized_pnl')::numeric)
  on conflict(id) do nothing;
  get diagnostics n=row_count;
  return n=1;
end;
$function$
;
revoke all on function public.ckq_room_record_fill(jsonb) from public, anon, authenticated;
grant execute on function public.ckq_room_record_fill(jsonb) to service_role;
