import assert from'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
const d=new PGlite();
const [actor1,owner1,actor2,owner2,unverified,owner3,adv,request]=Array.from({length:8},()=>crypto.randomUUID());
const companyId=crypto.randomUUID();
const q=async(s,p=[])=>Object.values((await d.query(s,p)).rows[0]??{})[0];
try{
 await d.exec("create role anon;create role authenticated;create role service_role;create schema ckq_room_paper_private;create schema auth;create function auth.uid() returns uuid stable language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create table auth.users(id uuid primary key,email_confirmed_at timestamptz);create table ckq_room_paper_private.character_bindings(character_id uuid primary key,owner_id uuid not null);create table ckq_room_paper_private.settlement_wallets(actor_id uuid primary key,cash_cents bigint not null,realized_cents bigint not null)");
 for(const [a,o] of [[actor1,owner1],[actor2,owner2],[unverified,owner3]]){await d.query('insert into auth.users values($1,case when $1::uuid=$2::uuid then null else now() end)',[o,owner3]);await d.query('insert into ckq_room_paper_private.character_bindings values($1,$2)',[a,o]);await d.query('insert into ckq_room_paper_private.settlement_wallets values($1,1000000,0)',[a]);}
 for(const path of ['01-ledger.sql','02-pilot.sql']) await d.exec(readFileSync(new URL(path,import.meta.url),'utf8'));
 const enroll=(a=actor1,o=owner1)=>q('select public.ckq_usd_advice_enroll_pilot($1,$2,$3,$4)',[companyId,o,a,adv]);
 const session=(o)=>q("select set_config('request.jwt.claim.sub',$1,false)",[o]);
 const start=(surface='hq',id=actor1,r=request)=>q('select public.ckq_usd_advice_start_my_card($1,$2,$3)',[id,r,surface]);
 const read=(id)=>q('select public.ckq_usd_advice_get_my_card($1)',[id]);
 await d.exec('set role anon'); await assert.rejects(start(),e=>e.code==='42501');await d.exec('reset role');
 await d.exec('set role authenticated'); await session(owner1); await assert.rejects(enroll(),e=>e.code==='42501');assert.equal(await start(),null);await d.exec('reset role');
 await d.exec('set role service_role');assert.equal(await enroll(actor1,owner2),null);assert.equal(await enroll(unverified,owner3),null);
 const company=await enroll();assert.ok(company);assert.equal(await enroll(),company);assert.equal(await enroll(actor2,owner2),null);await d.exec('reset role');
 await d.exec('set role authenticated'); await session(owner2); assert.equal(await start(),null);assert.equal(await start('hq',actor2),null);await session(owner1);
 const created=await start(), repeated=await start('scanner'); assert.deepEqual(created,repeated);assert.equal(created.company_id,company);
 const createdScanner=await start('scanner',actor1,crypto.randomUUID()); assert.notEqual(createdScanner.id,created.id);
 assert.equal((await q('select public.ckq_usd_advice_list_my_cards()')).length,2);
 assert.equal((await read(created.id)).started_in,'hq');assert.deepEqual((await read(created.id)).decisions,[]);
 assert.equal(await read(crypto.randomUUID()),null);await session(owner2); assert.equal(await read(created.id),null);assert.deepEqual(await q('select public.ckq_usd_advice_list_my_cards()'),[]);await d.exec('reset role');
 const quote=await q("select public.ckq_usd_advice_ingest_quote($1,'QQQ',10000,statement_timestamp(),statement_timestamp()+interval '2 minute')",['a'.repeat(40)]);
 const prop=await q('select public.ckq_usd_advice_propose($1,$2,$3,$4,$5,$6,$7,$8,$9)',[company,adv,created.id,'strategy_entry',quote,'buy',5,10000,15]);

 const approve=(id=prop.id,r=crypto.randomUUID())=>q('select public.ckq_usd_advice_approve_my_proposal($1,$2)',[id,r]);
 const replayId=crypto.randomUUID();
 const initial=await q('select cash_cents from ckq_room_paper_private.settlement_wallets where actor_id=$1',[actor1]);
 await d.exec('set role anon');await assert.rejects(approve(),e=>e.code==='42501');
 await d.exec('reset role; set role authenticated');await session(owner2);
 assert.equal(await approve(),null);await session(owner1);
 await assert.rejects(q('select public.ckq_usd_advice_approve($1,$2,$3)',[owner1,prop.id,replayId]),e=>e.code==='42501');
 const outcome=await approve(prop.id,replayId);
 assert.equal(outcome.status,'simulated_filled');assert.equal(outcome.cash_cents,initial-50015);
 assert.deepEqual(await approve(prop.id,replayId),outcome);assert.equal((await approve()).status,'already_approved');
 await d.exec('reset role');
 const quote2=await q("select public.ckq_usd_advice_ingest_quote($1,'QQQ',11000,statement_timestamp(),statement_timestamp()+interval '2 minute')",['b'.repeat(40)]);
 const sell=(id)=>q('select public.ckq_usd_advice_propose($1,$2,$3,$4,$5,$6,$7,$8,$9)',[company,adv,id,'target_reached',quote2,'sell',5,11000,17]);
 const s=await sell(created.id), wrong=await sell(createdScanner.id);
 await d.exec('set role authenticated');await session(owner1);
 if(wrong)assert.equal((await approve(wrong.id)).status,'insufficient_shares');
 const exit=await approve(s.id);assert.equal(exit.realized_cents,4968);assert.equal(exit.cash_cents,initial+4968);
 const decisions=(await read(created.id)).decisions;
 assert.equal(decisions.find(x=>x.side==='sell').fill_id,exit.fill_id);
 assert.equal(decisions.find(x=>x.side==='sell').reason_code,'target_reached');
 assert.equal(decisions.find(x=>x.side==='sell').realized_cents,4968);
 assert.equal(decisions.find(x=>x.side==='buy').fill_id,outcome.fill_id);
 assert.equal(decisions.find(x=>x.side==='buy').reason_code,'strategy_entry');
 assert.ok((await read(createdScanner.id)).decisions.every(x=>!x.fill_id));
 await d.exec('reset role');
 assert.equal(await q('select count(*)::int from ckq_room_paper_private.usd_advice_fills'),2);
 console.log('PASS unavailable before enrollment; owner-only approval; duplicate safe; separate cards; two USD fills; same-card realized P/L');

}catch(e){console.error(e.message,e.code,e.where,e.query);process.exitCode=1;}finally{await d.close();}
