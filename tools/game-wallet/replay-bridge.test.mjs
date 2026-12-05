import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const local=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const db=new PGlite();
try {
await db.exec(`
create role anon; create role authenticated; create role service_role; create schema auth;
create table auth.sessions(id uuid primary key,user_id uuid not null,not_after timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
`);
await db.exec(local('./replay-bridge-upstream.sql'));
await db.exec(local('./pilot.sql'));
await db.exec(local('./replay-bridge.sql'));
await db.exec(`
-- Reproduce the established RPC's service-role-only grant in the local fixture.
-- The copied reserve/finalize operation definitions are unchanged.
revoke all on function public.ckq_replay_reserve(uuid,uuid,uuid,bigint,timestamptz) from public,anon,authenticated;
revoke all on function public.ckq_replay_finalize(uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function public.ckq_replay_reserve(uuid,uuid,uuid,bigint,timestamptz) to service_role;
grant execute on function public.ckq_replay_finalize(uuid,uuid,bigint) to service_role;
-- These wrappers expose synthetic season/result input ONLY to the disposable fixture.
create function public.qa_replay_test_reserve(uuid,uuid,bigint,timestamptz)
 returns text language sql security definer set search_path='' as $$
 select ckq_replay_private.qa_replay_reserve($1,$2,$3,$4) $$;
create function public.qa_replay_test_finalize(uuid,bigint)
 returns jsonb language sql security definer set search_path='' as $$
 select ckq_replay_private.qa_replay_finalize($1,$2) $$;
create function public.qa_replay_test_buy(uuid)
 returns jsonb language sql security definer set search_path='' as $$
 select public.ckq_replay_buy_first(ckq_replay_private.qa_current_account(),$1,'acc:sun') $$;
revoke all on function public.qa_replay_test_reserve(uuid,uuid,bigint,timestamptz),
 public.qa_replay_test_finalize(uuid,bigint), public.qa_replay_test_buy(uuid) from public,anon;
grant execute on function public.qa_replay_test_reserve(uuid,uuid,bigint,timestamptz),
 public.qa_replay_test_finalize(uuid,bigint), public.qa_replay_test_buy(uuid) to authenticated;
`);
const u=n=>'ee000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [a,b,wa,wb,sa,sb,season,run,other]=Array.from({length:9},(_,n)=>u(n+1));
await db.query('insert into auth.sessions(id,user_id) values ($1,$2),($3,$4)',[sa,a,sb,b]);
await db.query('insert into ckq_replay_private.accounts values($1,30000),($2,7000)',[wa,wb]);
await db.query('insert into ckq_replay_private.qa_identity values($1,$2),($3,$4)',[a,wa,b,wb]);
const due='2099-12-31T00:00:00Z';
const q=async(s,p=[])=> (await db.query(s,p)).rows[0].x;
const wallet=()=>q('select public.ckq_qa_game_wallet() x');
const reserve=(r=run,c=10000)=>q('select public.qa_replay_test_reserve($1,$2,$3,$4) x',[season,r,c,due]);
const settle=(c=14000)=>q('select public.qa_replay_test_finalize($1,$2) x',[run,c]);
const buy=()=>q('select public.qa_replay_test_buy($1) x',[run]);
const role=async(k,sub,session_id,is_anonymous=false)=>{
 await db.exec('reset role; set role '+k);
 await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub,session_id,is_anonymous})]);
};
await role('anon');await assert.rejects(reserve(),/permission denied/);
await role('authenticated',a,sa,true);await assert.rejects(reserve(),/wallet_not_authorized/);
await role('authenticated',a,sb);await assert.rejects(settle(),/wallet_not_authorized/);
await role('authenticated',a,sa);
await assert.rejects(db.query('select public.ckq_replay_finalize($1,$2,1)',[wa,run]),/permission denied/);
assert.equal(await wallet(),30000);
assert.deepEqual((await Promise.all([reserve(),reserve()])).sort(),['already_reserved','reserved']);
assert.equal(await wallet(),20000);
await assert.rejects(reserve(other),/replay_reservation_conflict/);
await assert.rejects(reserve(run,9999),/replay_reservation_conflict/);
assert.equal((await settle()).status,'not_finished');
assert.equal((await buy()).status,'no_verified_reward');
await role('authenticated',b,sb);
assert.equal(await settle(),null);
assert.equal((await buy()).status,'no_verified_reward');
assert.equal(await wallet(),7000);
await db.exec('reset role');
// Advance just this fixture settlement to past due, no production clock override.
await db.query("update ckq_replay_private.settlements set due_at=now()-interval '1 second' where run_id=$1",[run]);
await role('authenticated',a,sa);
assert.deepEqual((await Promise.all([settle(),settle()])).map(x=>x.status).sort(),['already_paid','paid']);
await assert.rejects(settle(15000),/replay_credit_conflict/);
assert.equal(await wallet(),34000);
assert.equal((await buy()).status,'purchased');
assert.equal((await buy()).status,'already_owned');
assert.equal(await wallet(),20000);
await db.exec('reset role');
assert.equal(await q('select count(*) x from ckq_replay_private.settlements'),1);
assert.equal(await q('select count(*) x from ckq_replay_private.shop_ownership'),1);
assert.equal(await q('select count(*) x from ckq_replay_private.qa_spends'),0);
await db.query('delete from auth.sessions where id=$1',[sa]);
await role('authenticated',a,sa);
await assert.rejects(settle(),/wallet_not_authorized/);
console.log('PASS replay bridge: actual reserve/finalize/purchase SQL; shared balance 30000 > 20000 > 34000 > 20000; no duplicate debit/credit/purchase; non-owner/anonymous/revoked blocked');
} finally {await db.close()}
