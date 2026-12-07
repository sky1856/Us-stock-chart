
-- Pre-open pilot only: one independently verified representative and one exact adviser.
-- Must run AFTER the private USD adviser/meeting-card ledger migration.
create table ckq_room_paper_private.usd_advice_pilot (
  singleton boolean primary key default true check(singleton),
  company_id uuid not null unique references ckq_room_paper_private.usd_advice_companies(company_id),
  operator_owner_id uuid not null references auth.users(id),
  adviser_id uuid not null,
  foreign key(company_id,adviser_id) references ckq_room_paper_private.usd_advice_advisers(company_id,adviser_id)
);
create table ckq_room_paper_private.usd_advice_card_requests (
  company_id uuid,
  card_id uuid,
  request_id uuid not null,
  started_in text not null check(started_in in ('hq','scanner')),
  created_at timestamptz not null default statement_timestamp(),
  primary key(company_id,card_id),
  unique(company_id,request_id),
  foreign key(company_id,card_id) references ckq_room_paper_private.usd_advice_meeting_cards(company_id,card_id)
);
alter table ckq_room_paper_private.usd_advice_pilot enable row level security;
alter table ckq_room_paper_private.usd_advice_card_requests enable row level security;
revoke all on table ckq_room_paper_private.usd_advice_pilot,ckq_room_paper_private.usd_advice_card_requests
  from public,anon,authenticated,service_role;

-- Operator-only. Inputs must be established through intentionally verified sign-in and exact IDs.
-- Existing anonymous session/local PIN, names, legacy wallet balances, and G proofs are not accepted.
create function public.ckq_usd_advice_enroll_pilot(p_company uuid,p_owner uuid,p_actor uuid,p_adviser uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare enrolled uuid; old_actor uuid; old_owner uuid; old_adviser uuid; usable boolean;
begin
  if p_company is null or p_owner is null or p_actor is null or p_adviser is null then return null; end if;
  select true into usable from ckq_room_paper_private.character_bindings c
    join ckq_room_paper_private.settlement_wallets w on w.actor_id=c.character_id
    join auth.users u on u.id=c.owner_id
    where c.character_id=p_actor and c.owner_id=p_owner and u.email_confirmed_at is not null for share of c;
  if not found then return null; end if;
  perform pg_advisory_xact_lock(612061,1419);
  select p.company_id,p.operator_owner_id,p.adviser_id,c.actor_id into enrolled,old_owner,old_adviser,old_actor
    from ckq_room_paper_private.usd_advice_pilot p join ckq_room_paper_private.usd_advice_companies c on c.company_id=p.company_id;
  if found then
    return case when enrolled=p_company and old_owner=p_owner and old_actor=p_actor and old_adviser=p_adviser then enrolled else null end;
  end if;
  insert into ckq_room_paper_private.usd_advice_companies(company_id,actor_id,active)
    values(p_company,p_actor,true) returning company_id into enrolled;
  insert into ckq_room_paper_private.usd_advice_advisers(company_id,adviser_id,active)
    values(enrolled,p_adviser,true);
  insert into ckq_room_paper_private.usd_advice_pilot(company_id,operator_owner_id,adviser_id)
    values(enrolled,p_owner,p_adviser);
  return enrolled;
end;
$$;

-- The user requests a NEW empty canonical card. Source label is informational only.
-- Do not import an old name/browser card or accept an ID supplied by a browser as authoritative.
create function public.ckq_usd_advice_start_my_card(p_actor uuid,p_request uuid,p_surface text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare co uuid; new_card uuid; original_surface text; actor_auth uuid:=auth.uid();
begin
  if actor_auth is null or p_actor is null or p_request is null or p_surface is null or p_surface not in ('hq','scanner') then return null; end if;
  select c.company_id into co from ckq_room_paper_private.usd_advice_companies c
    join ckq_room_paper_private.usd_advice_pilot p on p.company_id=c.company_id
    join ckq_room_paper_private.character_bindings b on b.character_id=c.actor_id
    where c.active and c.actor_id=p_actor and b.owner_id=actor_auth and p.operator_owner_id=actor_auth for update of c for share of b;
  if not found then return null; end if;
  select card_id,started_in into new_card,original_surface from ckq_room_paper_private.usd_advice_card_requests r
    where r.company_id=co and r.request_id=p_request;
  if not found then
    new_card:=gen_random_uuid(); original_surface:=p_surface;
    insert into ckq_room_paper_private.usd_advice_meeting_cards(company_id,card_id) values(co,new_card);
    insert into ckq_room_paper_private.usd_advice_card_requests(company_id,card_id,request_id,started_in)
      values(co,new_card,p_request,original_surface);
  end if;
  return jsonb_build_object('id',new_card,'company_id',co,'started_in',original_surface);
end;
$$;

-- Both pages use the exact same signed-in Supabase identity; no name, role label, or device token.
create function public.ckq_usd_advice_get_my_card(p_card uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',r.card_id,'company_id',r.company_id,'started_in',r.started_in,
    'created_at',r.created_at,'decisions',coalesce((select jsonb_agg(x.data) from
      (select jsonb_build_object('proposal_id',s.id,'side',s.side,'reason_code',s.reason_code,'ticker',q.ticker,
         'quantity',s.quantity,'quote_cents',q.price_cents,'expires_at',s.expires_at,
         'status',case when f.fill_id is not null then 'simulated_filled'
                when s.expires_at<=statement_timestamp() then 'expired' else 'awaiting_approval' end,
         'fill_id',f.fill_id,'realized_cents',f.realized_cents) data
       from ckq_room_paper_private.usd_advice_proposals s
       join ckq_room_paper_private.usd_advice_quotes q on q.quote_id=s.quote_id
       left join ckq_room_paper_private.usd_advice_fills f on f.proposal_id=s.id
       where s.actor_id=c.actor_id and s.company_id=c.company_id and s.card_id=r.card_id
       order by s.expires_at desc,s.id limit 100) x),'[]'::jsonb))
  from ckq_room_paper_private.usd_advice_card_requests r
    join ckq_room_paper_private.usd_advice_companies c using(company_id)
    join ckq_room_paper_private.usd_advice_pilot p using(company_id)
    join ckq_room_paper_private.character_bindings b on b.character_id=c.actor_id
  where r.card_id=p_card and c.active and b.owner_id=auth.uid() and p.operator_owner_id=auth.uid()
$$;
create function public.ckq_usd_advice_list_my_cards()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(x.data),'[]'::jsonb)
  from (select jsonb_build_object('id',r.card_id,'company_id',r.company_id,'started_in',r.started_in,'created_at',r.created_at) data
    from ckq_room_paper_private.usd_advice_card_requests r
    join ckq_room_paper_private.usd_advice_companies c using(company_id)
    join ckq_room_paper_private.usd_advice_pilot p using(company_id)
    join ckq_room_paper_private.character_bindings b on b.character_id=c.actor_id
    where c.active and b.owner_id=auth.uid() and p.operator_owner_id=auth.uid() order by r.created_at desc,r.card_id limit 25) x
$$;

revoke all on function public.ckq_usd_advice_enroll_pilot(uuid,uuid,uuid,uuid),
  public.ckq_usd_advice_start_my_card(uuid,uuid,text),public.ckq_usd_advice_get_my_card(uuid),
  public.ckq_usd_advice_list_my_cards() from public,anon,authenticated,service_role;
grant execute on function public.ckq_usd_advice_enroll_pilot(uuid,uuid,uuid,uuid) to service_role;
grant execute on function public.ckq_usd_advice_start_my_card(uuid,uuid,text),
  public.ckq_usd_advice_get_my_card(uuid),public.ckq_usd_advice_list_my_cards() to authenticated;

create function public.ckq_usd_advice_approve_my_proposal(p_id uuid,p_request uuid)
returns jsonb language sql security definer set search_path='' as $$
 select public.ckq_usd_advice_approve(auth.uid(),d.id,p_request)
 from ckq_room_paper_private.usd_advice_proposals d
 join ckq_room_paper_private.usd_advice_pilot p
   on p.company_id=d.company_id and p.adviser_id=d.adviser_id
 join ckq_room_paper_private.character_bindings b on b.character_id=d.actor_id
 where d.id=p_id and p.operator_owner_id=auth.uid() and b.owner_id=auth.uid()
$$;
revoke all on function public.ckq_usd_advice_approve_my_proposal(uuid,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.ckq_usd_advice_approve_my_proposal(uuid,uuid) to authenticated;
