-- QA ONLY. Load after the staged auction/store overlay and the pinned wallet pilot.
-- It tightens existing user-facing signatures. It creates no ledger, account, or grant.
begin;
create function ckq_antique_private.qa_require_bound_account()
returns uuid language plpgsql stable set search_path='' as $$
declare account uuid:=ckq_replay_private.qa_current_account();
begin
 if account is null or account is distinct from ckq_antique_private.resolve_wallet(auth.uid(),null)
 then raise exception 'wallet_not_authorized';end if;
 return account;
end $$;
revoke all on function ckq_antique_private.qa_require_bound_account() from public,anon,authenticated,service_role;

create or replace function public.ckq_game_place_antique_bid(p_lot uuid,p_request uuid,p_amount bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform ckq_antique_private.qa_require_bound_account();
 return ckq_antique_private.place_bid(p_lot,p_request,p_amount,auth.uid(),null);
end $$;

create or replace function public.ckq_game_antique_store(p_reveal boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 return ckq_antique_private.store_day(ckq_antique_private.qa_require_bound_account(),p_reveal);
end $$;

create or replace function public.ckq_game_buy_store_antique(p_offer uuid,p_price bigint)
returns text language plpgsql security definer set search_path='' as $$
begin
 return ckq_antique_private.store_buy(ckq_antique_private.qa_require_bound_account(),p_offer,p_price);
end $$;
commit;