import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,webcrypto} from 'node:crypto';
import {buildStrategyResearch} from '../../supabase/functions/ckq-strategy-research/handler.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const dates=Array.from({length:180},(_,i)=>new Date(Date.UTC(2026,5,8+i)).toISOString().slice(0,10))
  .filter(d=>![0,6].includes(new Date(d).getUTCDay()));
const asOf=dates.at(-1), symbols=['AAPL','MSFT','NVDA','QQQ'];
const m={asOf,dates,tickers:symbols.map((t,i)=>({t,r:i+1})),series:Object.fromEntries(symbols.map((t,i)=>[t,{
  off:0,lastReal:asOf,c:dates.map((_,j)=>90+i+j/3+5*Math.sin(j/7)),
  o:dates.map((_,j)=>91+i+j/3+5*Math.sin(j/7)),v:dates.map(()=>50000)}]))};
const raw='window.MARKET='+JSON.stringify(m)+';';
const sha=createHash('sha256').update(raw).digest('hex');
const requestId='34567890-1234-4567-8012-123456789012';
const token='Bearer test.token.test';
const make=(body={request_id:requestId,months:3,crew:['crew-1']},headers={authorization:token})=>
  new Request('https://app/functions/v1/ckq-strategy-research',{method:'POST',headers,body:JSON.stringify(body)});
function setup(extra={}){
  const trace=[], db=new Map();
  const f=buildStrategyResearch({enabled:true,commit:'1'.repeat(40),marketSha:sha,engineSha:'a'.repeat(64),
    now:()=>Date.parse(m.asOf+'T12:00:00Z'), authenticate:async()=>({id:'owner',is_anonymous:false,app_metadata:{ckq_strategy_research_admin:true}}),
    fetch:async url=>{trace.push('fetch');assert.match(url,/1{40}\/scripts\/data\.js$/);return new Response(raw)},
    archive:async (_raw,key)=>{trace.push('archive');assert.equal(sha,key)},
    append:async a=>{trace.push('append');let result=db.has(a.manifest.runId)?'unchanged':'saved';db.set(a.manifest.runId,a);return result},
    ...extra});
  return {trace,db,f};
}
test('authenticated run persists source before result; retries do not duplicate',async()=>{
  const {f,trace,db}=setup();
  const first=await f(make());assert.equal(first.status,200);assert.equal((await first.json()).status,'saved');
  assert.equal((await (await f(make())).json()).status,'unchanged');
  assert.equal(db.size,1);assert.deepEqual(trace,['fetch','archive','append','archive','append']);
  const [a]=db.values();assert(a.decisions.length>100);assert(a.fills.length>0);
  assert.equal(a.manifest.provenance.track,'companion_rule_replay_v1');
});
test('unauthorized, client prices and stale or mismatched data never save',async()=>{
  let g=setup({authenticate:async()=>({id:'guest',is_anonymous:true,app_metadata:{}})});
  assert.equal((await g.f(make())).status,403);assert.deepEqual(g.trace,[]);
  g=setup();assert.equal((await g.f(make({...{request_id:requestId,months:3,crew:['crew-1']},fills:[]}))).status,400);
  assert.equal((await g.f(make(undefined,{origin:'https://untrusted.example',authorization:token}))).status,403);
  g=setup({marketSha:'b'.repeat(64)});assert.equal((await g.f(make())).status,503);assert.deepEqual(g.trace,['fetch']);
  g=setup({now:()=>Date.parse(m.asOf+'T12:00:00Z')+8*86400000});assert.equal((await g.f(make())).status,503);assert.deepEqual(g.trace,['fetch']);
});
test('snapshot failure never replaces latest board result',async()=>{
  const g=setup({archive:async()=>{throw Error('network');}});
  assert.equal((await g.f(make())).status,503);assert.equal(g.db.size,0);
});
