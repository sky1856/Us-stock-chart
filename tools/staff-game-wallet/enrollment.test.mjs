import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE||'/tmp/ckq-strategy-auction-pg/node_modules/@electric-sql/pglite/dist/index.js');
const db=new PGlite();
const call=async()=> (await db.query("select public.ckq_link_hq_staff_game_wallets() as r")).rows[0].r;
try{
 await db.exec(`create role anon; create role authenticated; create role service_role;
 create schema ckq_replay_private; create schema ckq_game_round_private;
 create table ckq_replay_private.accounts(id uuid primary key,game_cents bigint not null check(game_cents>=0));
 create table ckq_game_round_private.test_usd(id int primary key,cash bigint);
 create table ckq_game_round_private.test_legacy(id int primary key,balance bigint);
 insert into ckq_game_round_private.test_usd values(1,1000000);
 insert into ckq_game_round_private.test_legacy values(1,1611200);
 insert into ckq_replay_private.accounts values('00000000-0000-4000-8000-000000000011',10000),('00000000-0000-4000-8000-000000000012',20500);`);
 await db.exec(await readFile(new URL('./enrollment.sql',import.meta.url),'utf8'));
 for(const role of ['anon','authenticated']){
   await db.exec('set role '+role);await assert.rejects(call(),e=>e.code==='42501');await db.exec('reset role');
 }
 await db.exec('set role service_role');assert.deepEqual(await call(),{status:'linked',count:6,created:6});await db.exec('reset role');
 const roster=()=>db.query('select staff_key,game_account_id,game_cents from ckq_game_round_private.hq_staff_wallet_bindings join ckq_replay_private.accounts on id=game_account_id order by staff_key').then(x=>x.rows);
 const first=await roster();
 assert.deepEqual(first.map(x=>x.staff_key),['advisor','choko','designer','dev','ops','qa']);
 assert.equal(new Set(first.map(x=>x.game_account_id)).size,6);
 assert.ok(first.every(x=>x.game_cents===0));
 await db.exec("update ckq_replay_private.accounts set game_cents=3000 where id=(select game_account_id from ckq_game_round_private.hq_staff_wallet_bindings where staff_key='qa')");
 await db.exec('set role service_role');assert.deepEqual(await call(),{status:'linked',count:6,created:0});await db.exec('reset role');
 assert.deepEqual((await roster()).map(x=>x.game_account_id),first.map(x=>x.game_account_id));
 assert.equal((await roster()).find(x=>x.staff_key==='qa').game_cents,3000);
 assert.deepEqual((await db.query("select game_cents from ckq_replay_private.accounts where id in ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000012') order by id")).rows.map(x=>x.game_cents),[10000,20500]);
 assert.equal((await db.query("select cash from ckq_game_round_private.test_usd")).rows[0].cash,1000000);
 assert.equal((await db.query("select balance from ckq_game_round_private.test_legacy")).rows[0].balance,1611200);
 console.log('PASS six fixed staff keys, unique G wallets, no double creation or balance reset, guest/admin/legacy/USD isolated, public callers rejected');
}finally{await db.close()}
