import { buildRoomPaperSettlement } from './index.ts';

import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const now=Date.parse('2026-12-05T01:00:00Z');
const m={asOf:'2026-12-04',dates:['2026-12-03','2026-12-04'],tickers:[{t:'QQQ',r:null},{t:'NKE',r:null},{t:'MISSING',r:1},{t:'BTC-USD',kind:'crypto'}],
  series:{QQQ:{off:0,lastReal:'2026-12-04',c:[101,103]},NKE:{off:1,lastReal:'2026-12-04',c:[99.99]},MISSING:{off:0,lastReal:'2026-12-03',c:[5,5]},'BTC-USD':{off:0,lastReal:'2026-12-04',c:[9000,9000]}}};
const raw='window.MARKET='+JSON.stringify(m)+';\n', hash=createHash('sha256').update(raw).digest('hex');
const actor='55555555-5555-4555-8555-555555555555', auth='Bearer '+'x'.repeat(35), reqId='99999999-9999-4999-8999-999999999999';
let calls=[],writes=[],allowed=true, anon=false;
const deps={now:()=>now,commit:'a1'.repeat(20),hash,fetch:async u=>{calls.push(u);return new Response(raw)},
  authenticate:async()=>({id:actor,is_anonymous:anon,app_metadata:{ckq_room_paper_enabled:allowed,ckq_room_paper_role:'employee'}}),
  settle:async p=>{writes.push(p);return {fill_id:'12345678-1234-4123-8123-123456789abc'}}};
const endpoint=buildRoomPaperSettlement(deps), good={request_id:reqId,ticker:'QQQ',units_4dp:12345,side:'buy',publish_public:false};
const req=(o,headers={})=>new Request('https://invalid.test',{method:'POST',headers:{authorization:auth,...headers},body:JSON.stringify(o)});
const status=async(r)=> (await endpoint(r)).status;
assert.equal(await status(req(good,{authorization:''})),401);
assert.equal(await status(req(good,{origin:'https://evil.invalid'})),403);
allowed=false;assert.equal(await status(req(good)),403);allowed=true;
anon=true;assert.equal(await status(req(good)),403);anon=false;
for(const field of ['price','mode','actor_id','pnl','fill_id','market_date','origin'])assert.equal(await status(req({...good,[field]:1})),400);
assert.equal(await status(req({...good,units_4dp:1.1})),400);
assert.equal(calls.length,0);
assert.equal(await status(req({...good,ticker:'BTC-USD'})),422);
assert.equal(await status(req({...good,ticker:'MISSING'})),503);
assert.equal(await status(req(good)),200);
assert.deepEqual(writes[0],{p_actor:actor,p_request:reqId,p_ticker:'QQQ',p_side:'buy',p_units:12345,p_price:103,p_market_date:'2026-12-04',p_source_hash:hash,p_role:'employee',p_publish:false});
assert.equal(await status(req({...good,ticker:'NKE',publish_public:true})),200);
assert.equal(writes[1].p_price,99.99);
assert.equal(writes[1].p_publish,true);
assert.equal(calls.length,1);
assert.equal((await buildRoomPaperSettlement({...deps,hash:'00'.repeat(32)})(req(good))).status,503);
assert.equal((await buildRoomPaperSettlement({...deps,now:()=>now+9*86400000})(req(good))).status,503);
assert.equal((await buildRoomPaperSettlement({...deps,settle:async()=>{throw Error('insufficient_units')}})(req(good))).status,409);
assert.equal(writes.length,2);
console.log('24 assertions passed: authorization, origin, browser fill rejection, trust pin, stale data, quote, account and consent mapping, error mapping.');
