-- One-time private operator authorization. Never expose creation of codes via HTTP.
-- This migration makes no code, opens no lots, and does not touch existing balances.
create table ckq_antique_private.featured_publish_codes (
  code_hash text primary key check (code_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  lot_id uuid unique references ckq_antique_private.lots(lot_id),
  action text not null default 'publish' check (action in ('publish','reset')),
  reset_result jsonb
);
alter table ckq_antique_private.featured_publish_codes enable row level security;
revoke all on ckq_antique_private.featured_publish_codes from public,anon,authenticated,service_role;

alter table ckq_antique_private.lots add column if not exists cancelled_at timestamptz;

create function public.ckq_antique_publish_featured(
  p_code_hash text,p_item text,p_opening bigint,p_increment bigint,p_start timestamptz
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  code ckq_antique_private.featured_publish_codes%rowtype;
  l ckq_antique_private.lots%rowtype;
  now_at timestamptz := statement_timestamp();
  starts timestamptz;
begin
  if p_code_hash is null or p_code_hash !~ '^[a-f0-9]{64}$'
    or p_item is distinct from 'founder-pocketwatch' then
    return jsonb_build_object('status','not_authorized');
  end if;
  select * into code from ckq_antique_private.featured_publish_codes
    where code_hash=p_code_hash for update;
  if not found or code.action<>'publish' or code.expires_at<=now_at then
    return jsonb_build_object('status','not_authorized');
  end if;
  if code.lot_id is not null then
    select * into strict l from ckq_antique_private.lots where lot_id=code.lot_id;
    return jsonb_build_object('status','published','lot_id',l.lot_id,'starts_at',l.starts_at,'ends_at',l.ends_at);
  end if;
  starts:=coalesce(p_start, now_at);
  if p_opening is null or p_increment is null or p_opening not between 100 and 10000000
     or p_increment not between 100 and p_opening or p_opening%100<>0 or p_increment%100<>0
     or not isfinite(starts) or starts<now_at-interval '1 minute' or starts>now_at+interval '30 days' then
    return jsonb_build_object('status','invalid_terms');
  end if;
  starts:=greatest(starts,now_at);
  perform pg_advisory_xact_lock(61206,2201);
  if exists(select 1 from ckq_antique_private.lots where item_key=p_item and cancelled_at is null) then
    return jsonb_build_object('status','already_listed');
  end if;
  insert into ckq_antique_private.lots(item_key,starts_at,ends_at,opening_cents,increment_cents,published)
    values(p_item,starts,starts+interval '24 hours',p_opening,p_increment,true)
    returning * into l;
  update ckq_antique_private.featured_publish_codes set lot_id=l.lot_id where code_hash=p_code_hash;
  return jsonb_build_object('status','published','lot_id',l.lot_id,'starts_at',l.starts_at,'ends_at',l.ends_at);
end;
$$;
revoke all on function public.ckq_antique_publish_featured(text,text,bigint,bigint,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.ckq_antique_publish_featured(text,text,bigint,bigint,timestamptz) to service_role;

