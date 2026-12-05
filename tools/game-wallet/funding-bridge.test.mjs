import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {PGlite} from '@electric-sql/pglite';
const git=(ref,p)=>execFileSync('git',['show',ref+':'+p],{encoding:'utf8'});
const local=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const FUND='ee46afea36829149480fa222f9e38a50390f0476', AUC='97325b5d5ee39b9dd67ccba81487c079c33baf5b';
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
await db.exec(git(FUND,'supabase/migrations/20261205181000_ckq_game_equity_funding_stage.sql'));
await db.exec(git(AUC,'supabase/migrations/20261205190000_ckq_antique_auction_stage.sql'));
await db.exec(git(AUC,'supabase/migrations/20261205200000_ckq_antique_store_stage.sql'));
await db.exec(local('./replay-bridge-upstream.sql'));
await db.exec(git(AUC,'tools/game-auction/shared-wallet-overlay.sql'));
await db.exec(local('./pilot.sql'));
await db.exec(local('./funding-bridge.sql'));
const u=n=>'f0000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [seller,buyer,other,bot,sellerUid,buyerUid,thirdUid,ss,sb,st,seat,run,lot,r1,r2,r3,r4,r5]=
 Array.from({length:18},(_,i)=>u(i+1));
const q=async(sql,p=[])=> (await db.query(sql,p)).rows[0]?.x;
const rows=async(sql,p=[])=> (await db.query(sql,p)).rows;
await db.query('insert into auth.sessions values($1,$2,null),($3,$4,null),($5,$6,null)',[ss,sellerUid,sb,buyerUid,st,thirdUid]);
await db.query('insert into ckq_replay_private.accounts values($1,1000),($2,10000),($3,10000),($4,1000)',[seller,buyer,other,bot]);
await db.query('insert into ckq_replay_private.qa_identity values($1,$2),($3,$4)',[sellerUid,seller,buyerUid,buyer]);
await db.query('insert into ckq_game_funding_private.qa_ai_enrollment values($1)',[bot]);
await db.query(`insert into ckq_game_funding_private.wallets
 (id,owner_uid,is_ai,active_company,cash_cents,withdrawable_cents,obligations_3d_cents,day4_reserve_cents,staff_confirmed_at,secretary_hired,advisor_hired,financials_verified_at)
 values ($1,$5,false,true,0,0,3000,0,now(),true,true,now()),
 ($2,$6,false,true,0,0,3000,0,now(),true,true,now()),
 ($3,$7,false,true,0,0,3000,0,now(),true,true,now()),
 ($4,null,true,true,0,1000,3000,1000,now(),false,false,now())`,[seller,buyer,other,bot,sellerUid,buyerUid,thirdUid]);
assert.equal(await q("select public.ckq_replay_reserve($1,$2,$3,1000,now()+interval '1 hour') x",[buyer,seat,run]),true);
await db.query("update ckq_replay_private.settlements set due_at=now()-interval '1 second' where run_id=$1",[run]);
assert.equal((await q('select public.ckq_replay_finalize($1,$2,500) x',[buyer,run])).status,'paid');

const role=async(k,sub,session_id,is_anonymous=false)=>{
 await db.exec('reset role; set role '+k);
 await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub,session_id,is_anonymous})]);
};
const wallet=()=>q('select public.ckq_qa_game_wallet() x');
const present=(ref,who,recipient,rep,cents,bps=500,max=null)=>q(
 'select public.ckq_game_present_funding($1,$2,$3,$4,$5,$6,$7) x',[ref,who,recipient,rep,cents,bps,max]);
const answer=(ref,yes,cents=null,bps=null)=>q('select public.ckq_game_respond_funding($1,$2,$3,$4) x',[ref,yes,cents,bps]);
const offers=()=>rows('select * from public.ckq_game_review_funding()');
await role('service_role');
await q("select public.ckq_game_open_first_antique($1,now()-interval '1 minute',1000,100)",[lot]);
await assert.rejects(present(r1,seller,other,sellerUid,3000),/invalid_offer/);
await assert.rejects(present(r1,bot,buyer,null,999),/not_in_distress/);
await present(r1,seller,buyer,sellerUid,3000);
await role('anon');await assert.rejects(offers(),/permission denied/);
await role('authenticated',thirdUid,st);assert.equal((await offers()).length,0);
await assert.rejects(answer(r1,true,3000,500),/not_authorized/);
await role('authenticated',buyerUid,ss);assert.equal((await offers()).length,0);
await assert.rejects(answer(r1,true,3000,500),/not_authorized/);
await role('authenticated',buyerUid,sb,true);await assert.rejects(answer(r1,true,3000,500),/not_authorized/);

await role('authenticated',buyerUid,sb);
assert.equal(await wallet(),9500);
assert.equal((await q('select public.ckq_game_place_antique_bid($1,$2,1000) x',[lot,u(31)])).status,'accepted');
assert.equal(await wallet(),8500);
assert.equal((await offers()).length,1);
await assert.rejects(answer(r1,true,3000,501),/stake_confirmation_mismatch/);
const result=await Promise.all([answer(r1,true,3000,500),answer(r1,true,3000,500)]);
assert.deepEqual(result.sort(),['accepted','already_accepted']);
assert.equal(await wallet(),5500);
await role('authenticated',sellerUid,ss);assert.equal(await wallet(),4000);

await role('service_role');
await present(r2,seller,buyer,sellerUid,2000);
await present(r3,bot,buyer,null,1000,500,1500);
await role('authenticated',buyerUid,sb);
assert.equal(await answer(r2,false),'declined');assert.equal(await wallet(),5500);
assert.equal(await answer(r3,true,1500,750),'accepted');assert.equal(await wallet(),4000);
await role('service_role');
await assert.rejects(present(r4,bot,buyer,null,1000),/not_in_distress/);
await present(r4,seller,buyer,sellerUid,1000);
await db.exec('reset role');
await db.query('update ckq_replay_private.accounts set game_cents=1000000000000 where id=$1',[seller]);
await role('authenticated',buyerUid,sb);
await assert.rejects(answer(r4,true,1000,500),/insufficient_game_cash/);
assert.equal(await wallet(),4000);
assert.equal((await offers())[0].offer_id,r4);
await db.exec('reset role');
assert.equal(await q('select count(*) x from ckq_game_funding_private.positions'),2);
assert.equal(await q("select sum(bps)::int x from ckq_game_funding_private.positions"),1250);
assert.equal(await q('select count(*) x from ckq_game_funding_private.wallets where cash_cents<>0'),0);
assert.equal(await q('select game_cents x from ckq_replay_private.accounts where id=$1',[bot]),2500);
assert.equal(await q('select count(*) x from ckq_replay_private.qa_spends'),0);
await db.query('delete from auth.sessions where id=$1',[sb]);
await role('authenticated',buyerUid,sb);
await assert.rejects(answer(r4,false),/not_authorized/);
console.log('PASS funding bridge: actual funding, replay reserve/payout and auction bid share one balance; UID gates, debit+credit once, AI canonical shortfall and rollback');
} finally {await db.close()}
