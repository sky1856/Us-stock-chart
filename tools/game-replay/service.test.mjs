import assert from 'node:assert/strict';
import {createBlindSeason} from '../../supabase/functions/_shared/ckq_game_replay_engine_draft.js';
import {createReplayService} from '../../supabase/functions/_shared/ckq_game_replay_service_draft.mjs';
const tick=30000,start=1800000000000;
const tape=Array.from({length:20},(_,i)=>({date:'2025-01-'+String(i+1).padStart(2,'0'),open:10+i,high:11+i,low:9+i,close:10.5+i}));
const season={...createBlindSeason('s-test-001',start,'a'.repeat(64),Array.from({length:10},(_,i)=>({ticker:'TEST'+i,tape}))),stakeCents:100000};
let now=start,wallets=new Map([['alice',150000],['bob',150000],['poor',50]]),runs=new Map(),entries=new Set(), q=Promise.resolve();
let denyCredit=false;
const store={transaction(account,seasonId,fn){
  const go=q.then(async()=>{
    let balance=wallets.get(account),run=runs.has(account)?structuredClone(runs.get(account)):null,keys=new Set(entries);
    const ret=await fn({getConfiguredSeason:()=>season,getRun:()=>run,saveRun:v=>{run=v;},
      reserveGameCents(n){if(!Number.isSafeInteger(n)||!(balance>=n))throw Error('no_funds');balance-=n;},
      creditGameCentsOnce(id,n){if(denyCredit)throw Error('transient');if(!keys.has(id)){keys.add(id);balance+=n;}}
    });
    wallets.set(account,balance);if(run)runs.set(account,run);entries=keys;return ret;
  });q=go.catch(()=>{});return go;
}};
const handle=createReplayService({store,clock:()=>now,newId:()=>String(17+Math.random()).slice(0,16).replace('.','-')});
const go=(a,req)=>handle(a,season.id,req);
await assert.rejects(go(null,{op:'join',alias:'A'}),/verified_identity/);
await assert.rejects(go('poor',{op:'join',alias:'A'}),/no_funds/);assert.equal(wallets.get('poor'),50);assert(!runs.has('poor'));
const [joined,jretry]=await Promise.all([go('alice',{op:'join',alias:'A',stakeCents:1}),go('alice',{op:'join',alias:'A'})]);assert.deepEqual(joined,jretry);
assert.equal(wallets.get('alice'),50000);assert.equal(joined.play.current.open,10);assert(!('close' in joined.play.current));assert.equal(joined.play.history.length,0);assert(!JSON.stringify(joined).includes('TEST0'));assert.equal(joined.season.choices.length,10);
await assert.rejects(go('alice',{op:'join',alias:'B'}),/alias_already_selected/);
await assert.rejects(go('bob',{op:'view',runId:joined.play.id}),/run_unavailable/);
await assert.rejects(go('alice',{op:'order',side:'buy',qty:1,day:2,orderId:'00000000-0000-0000-0000-000000000001'}),/order_day_closed/);
let order={op:'order',side:'buy',qty:12,day:1,orderId:'00000000-0000-0000-0000-000000000001'};
await go('alice',order);
await assert.rejects(go('alice',{...order,qty:13}),/order_id_conflict/);
now=start+tick-1;assert.equal((await go('alice',{op:'view'})).play.fills.length,0);
now=start+tick;assert.equal((await go('alice',order)).play.fills.length,1);
const day2=await go('alice',{op:'view'});assert.equal(day2.play.fills[0].price,11);assert.equal(day2.play.fills[0].day,2);assert.equal(day2.play.current.day,2);assert(!('date' in day2.play.fills[0]));assert.equal(day2.play.history.length,1);
await assert.rejects(go('alice',{op:'settle',now:start+tick*100}),/replay_not_finished/);assert.equal(wallets.get('alice'),50000);
now=start+20*tick;denyCredit=true;await assert.rejects(go('alice',{op:'settle'}),/transient/);assert.equal(wallets.get('alice'),50000);denyCredit=false;
const [end,retry]=await Promise.all([go('alice',{op:'settle'}),go('alice',{op:'settle'})]);assert.deepEqual(end,retry);assert.equal(end.play.ticker,'TEST0');assert.equal(entries.size,1);assert.equal(wallets.get('alice'),50000+end.settled.creditCents);assert.equal(wallets.get('bob'),150000);
console.log('PASS: identity, insufficient wallet rollback, double join, server clock, hidden data, order retries, late orders, failed payout retry, concurrent exactly-once payout');
