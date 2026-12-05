import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
await db.exec("create role anon; create role authenticated; create role service_role; create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;");
await db.exec(readFileSync(new URL('../../supabase/migrations/20261205181000_ckq_game_equity_funding_stage.sql',import.meta.url),'utf8'));
await db.exec(readFileSync(new URL('../../supabase/migrations/20261205190000_ckq_antique_auction_stage.sql',import.meta.url),'utf8'));
await db.exec(readFileSync(new URL('../../supabase/migrations/20261205200000_ckq_antique_store_stage.sql',import.meta.url),'utf8'));
await db.exec(readFileSync(new URL('./shared-wallet-ledger-fixture.sql',import.meta.url),'utf8'));
await db.exec(readFileSync(new URL('./shared-wallet-overlay.sql',import.meta.url),'utf8'));
const u=n=>'44000000-0000-4000-8000-'+String(n).padStart(12,'0');
await db.query('insert into ckq_replay_private.accounts values($1,9900),($2,10000),($3,10000)',[u(1),u(2),u(3)]);
assert.equal((await db.query("select public.ckq_replay_reserve($1,$2,$3,500,now()+interval '10 minutes') v",[u(1),u(7),u(8)])).rows[0].v,true);
await db.query("update ckq_replay_private.settlements set due_at=now()-interval '1 second' where run_id=$1",[u(8)]);
assert.deepEqual((await db.query('select public.ckq_replay_finalize($1,$2,600) v',[u(1),u(8)])).rows[0].v,{status:'paid',credit_cents:600});
assert.deepEqual((await db.query('select public.ckq_replay_finalize($1,$2,600) v',[u(1),u(8)])).rows[0].v,{status:'already_paid',credit_cents:600});
await db.query(`insert into ckq_game_funding_private.wallets(id,owner_uid,is_ai,active_company,cash_cents,withdrawable_cents,obligations_3d_cents,secretary_hired,advisor_hired,financials_verified_at)
values($1,$3,false,true,0,0,0,false,false,now()),($2,$4,false,false,0,0,0,false,false,now()),($5,null,true,true,0,0,0,false,false,now())`,[u(1),u(2),u(11),u(12),u(3)]);
const role=async (r,id='')=>{await db.exec('reset role; set role '+r);await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);};
const rows=async()=> (await db.query('select * from public.ckq_game_read_antique()')).rows;
const bid=(n,a)=>(db.query('select public.ckq_game_place_antique_bid($1,$2,$3) x',[u(9),u(n),a])).then(r=>r.rows[0].x);
await role('service_role');await db.query("select public.ckq_game_open_first_antique($1,now()-interval '23 hours 59 minutes',1000,100)",[u(9)]);
const initial=+(await rows())[0].closes_at;
await assert.rejects(db.query('select public.ckq_game_settle_antique($1)',[u(9)]),/auction_not_ended/);
await role('anon');assert.equal((await rows())[0].top_game_cents,null);await assert.rejects(bid(31,1200),/permission denied/);
await role('authenticated',u(11));await assert.rejects(bid(31,999),/below_minimum/);await bid(31,1000);await bid(31,1000);
await assert.rejects(bid(31,1300),/bid_request_conflict/);
assert.equal(+(await rows())[0].closes_at-initial,120000);
await role('authenticated',u(12));await assert.rejects(db.query('select public.ckq_game_place_ai_antique_bid($1,$2,1100,$3)',[u(9),u(42),u(3)]),/permission denied/);
await role('service_role');await assert.rejects(db.query('select public.ckq_game_place_ai_antique_bid($1,$2,1100,$3)',[u(9),u(42),u(1)]),/no_game_wallet/);
assert.equal((await db.query('select public.ckq_game_place_ai_antique_bid($1,$2,1100,$3) v',[u(9),u(42),u(3)])).rows[0].v.status,'accepted');
await role('authenticated',u(12));await bid(32,1200); // Guest with no company can bid.
await role('authenticated',u(11));await bid(33,1300);await bid(34,1500); // same bidder only pays difference
await assert.rejects(bid(35,10100),/insufficient_game_cash/);
await db.exec('reset role');
assert.deepEqual((await db.query('select game_cents as cash_cents from ckq_replay_private.accounts order by id')).rows,[{cash_cents:8500},{cash_cents:10000},{cash_cents:10000}]);
await db.exec(`update ckq_antique_private.lots set start_at=now()-interval '24 hours 9 minutes',
 base_end=now()-interval '9 minutes', close_at=now()+interval '1 minute'`);
const cap=+(await rows())[0].closes_at;
await role('authenticated',u(12));await bid(36,1700);assert.equal(+(await rows())[0].closes_at,cap);
await role('authenticated',u(11));await bid(37,1800);
await db.exec('reset role');
await db.exec(`update ckq_antique_private.lots set start_at=now()-interval '25 hours',
 base_end=now()-interval '1 hour', close_at=now()-interval '1 hour'`);
await role('authenticated',u(12));await assert.rejects(bid(38,2000),/auction_closed/);
await role('service_role');
for(let i=0;i<2;i++)assert.equal((await db.query('select public.ckq_game_settle_antique($1) s',[u(9)])).rows[0].s,'awarded');
await role('authenticated',u(12));assert.equal((await db.query('select * from public.ckq_game_own_antique()')).rows.length,0);
assert.equal((await db.query('select public.ckq_game_exhibit_antique($1,true) s',[u(9)])).rows[0].s,false);
await role('authenticated',u(11));
assert.equal((await db.query('select public.ckq_game_exhibit_antique($1,true) s',[u(9)])).rows[0].s,true);
assert.equal((await db.query('select * from public.ckq_game_own_antique()')).rows[0].office_charm_bonus,8);
await assert.rejects(db.query('select public.ckq_antique_scout_discount($1,$2,100)',[u(1),u(61)]),/permission denied/);
await role('service_role');
const discount=async (n,r)=>(await db.query('select public.ckq_antique_scout_discount($1,$2,$3) v',[u(1),u(n),r])).rows[0].v;
assert.equal(await discount(61,3000),3000); // better existing discount, does not consume prize perk
assert.equal(await discount(62,100),2500);
assert.equal(await discount(62,100),2500); // exact settlement retry
assert.equal(await discount(63,100),100); // once per Seoul day
await db.exec('reset role');
assert.deepEqual((await db.query('select game_cents as cash_cents from ckq_replay_private.accounts order by id')).rows,[{cash_cents:8200},{cash_cents:10000},{cash_cents:10000}]);
assert.equal((await db.query('select count(*) n from ckq_antique_private.awards')).rows[0].n,1);
await db.close();console.log('passed: shared replay wallet, exactly-once payout, no shadow cash, guest bid, bid escrow/refund, repeat protection, 2 minute extension, 10 minute cap, strict write grants, unique award and owner-only exhibit');
