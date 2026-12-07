-- Staged, non-live. No browser input, device tokens, balance migration, or market access.
create table ckq_game_round_private.hq_staff_wallet_bindings (
  staff_key text primary key check (staff_key in ('choko','advisor','designer','qa','dev','ops')),
  game_account_id uuid not null unique references ckq_replay_private.accounts(id) on delete restrict,
  linked_at timestamptz not null default statement_timestamp()
);
alter table ckq_game_round_private.hq_staff_wallet_bindings enable row level security;
revoke all on ckq_game_round_private.hq_staff_wallet_bindings from public,anon,authenticated,service_role;

create function public.ckq_link_hq_staff_game_wallets()
returns jsonb language plpgsql security definer set search_path='' as $$
declare key text; account uuid; new_count integer:=0; total integer;
begin
  perform pg_advisory_xact_lock(612071,1415);
  foreach key in array array['choko','advisor','designer','qa','dev','ops']::text[] loop
    if not exists(select 1 from ckq_game_round_private.hq_staff_wallet_bindings x where x.staff_key=key) then
      account:=gen_random_uuid();
      insert into ckq_replay_private.accounts(id,game_cents) values(account,0);
      insert into ckq_game_round_private.hq_staff_wallet_bindings(staff_key,game_account_id) values(key,account);
      new_count:=new_count+1;
    end if;
  end loop;
  select count(*) into total from ckq_game_round_private.hq_staff_wallet_bindings;
  return jsonb_build_object('status','linked','count',total,'created',new_count);
end;
$$;
revoke all on function public.ckq_link_hq_staff_game_wallets() from public,anon,authenticated,service_role;
grant execute on function public.ckq_link_hq_staff_game_wallets() to service_role;
