import {collect,parseMarket} from '../_shared/ckq_strategy_research_engine.mjs';

const origin='https://sky1856.github.io';
const calMonths=[3,6,9,12];
const ids=['crew-1','crew-2','crew-3','crew-4','crew-5','crew-6'];
const strategies=['trend-v1','pullback-v1'];
const sha=/^[a-f0-9]{64}$/;
const commitHex=/^[a-f0-9]{40}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'POST, OPTIONS',
  'access-control-allow-headers':'authorization, apikey, content-type','cache-control':'no-store','vary':'Origin'};
const reply=(body,status)=>new Response(JSON.stringify(body),{status,headers:{...headers,'content-type':'application/json'}});
async function bytes(response,max){
  if(Number(response.headers.get('content-length'))>max||!response.body) throw Error('invalid_body');
  const reader=response.body.getReader(), parts=[];let size=0;
  try {
    for(;;) {const {value,done}=await reader.read();if(done)break;
      size+=value.byteLength;if(size>max){await reader.cancel();throw Error('invalid_body');}parts.push(value);}
  } finally {reader.releaseLock();}
  const result=new Uint8Array(size);let off=0;
  for(const part of parts){result.set(part,off);off+=part.byteLength;}
  return result;
}
export function buildStrategyResearch(deps){
  let marketTask;
  const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  async function marketSnapshot() {
    if(!marketTask)marketTask=(async()=>{
      const r=await deps.fetch('https://raw.githubusercontent.com/sky1856/Us-stock-chart/'+deps.commit+'/scripts/data.js',
        {redirect:'error',signal:AbortSignal.timeout(12000)});
      if(!r.ok)throw Error('source_unavailable');
      const raw=await bytes(r,18000000);
      if(await digest(raw)!==deps.marketSha)throw Error('source_mismatch');
      return {raw,market:parseMarket(decoder.decode(raw))};
    })().catch(err=>{marketTask=undefined;throw err;});
    return marketTask;
  }
  return async req=>{
    const suppliedOrigin=req.headers.get('origin');
    if(suppliedOrigin&&suppliedOrigin!==origin)return reply({error:'forbidden'},403);
    if(req.method==='OPTIONS')return new Response(null,{headers,status:204});
    if(req.method!=='POST')return reply({error:'method'},405);
    if(!deps.enabled||!commitHex.test(deps.commit||'')||!sha.test(deps.marketSha||'')||
        !sha.test(deps.engineSha||''))return reply({error:'research_not_enabled'},503);
    const bearer=req.headers.get('authorization')||'';
    if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer))return reply({error:'sign_in'},401);
    let user;
    try{user=await deps.authenticate(bearer);}catch(_){return reply({error:'auth_unavailable'},503);}
    if(!user||typeof user.id!=='string'||user.is_anonymous!==false||
        user.app_metadata?.ckq_strategy_research_admin!==true)return reply({error:'not_research_admin'},403);
    let payload;
    try{
      payload=JSON.parse(decoder.decode(await bytes(req,768)));
      if(!payload||Array.isArray(payload)||Object.keys(payload).sort().join(',')!=='crew,months,request_id'||
          typeof payload.request_id!=='string'||!uuid.test(payload.request_id)||!calMonths.includes(payload.months)||
          !Array.isArray(payload.crew)||!payload.crew.length||payload.crew.length>ids.length||
          payload.crew.some(id=>!ids.includes(id))||new Set(payload.crew).size!==payload.crew.length)throw Error('invalid');
    }catch(_){return reply({error:'invalid_request'},400);}
    try{
      const {raw,market}=await marketSnapshot();
      const now=deps.now(), end=new Date(market.asOf+'T00:00:00Z'), stamp=end.getTime();
      if(!Number.isFinite(stamp)||stamp>now||now-stamp>7*86400000)return reply({error:'source_stale'},503);
      const month=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()-payload.months,1));
      const limit=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0)).getUTCDate();
      month.setUTCDate(Math.min(end.getUTCDate(),limit));
      const floor=month.toISOString().slice(0,10), from=market.dates.find(d=>d>=floor);
      if(!from||market.dates[0]>floor)throw Error('period_unavailable');
      const simulationId=await digest(new TextEncoder().encode(user.id+':'+payload.request_id.toLowerCase()));
      const artifact=collect(market,{simulationId,from,to:market.asOf,symbols:['AAPL','MSFT','NVDA','QQQ'],
        initialUsd:10000,feeBps:3,slippageBps:5,
        participants:[...payload.crew.map(id=>({id,strategy:strategies[ids.indexOf(id)%strategies.length]})),
          {id:'baseline',strategy:'benchmark-v1'}]},
      {repository:'sky1856/Us-stock-chart',path:'scripts/data.js',commit:deps.commit,
        sha256:deps.marketSha,collectorSha256:deps.engineSha,track:'companion_rule_replay_v1'});
      // The private snapshot must exist before the DB transaction can expose the newest summary.
      await deps.archive(raw,deps.marketSha);
      const status=await deps.append(artifact);
      if(!['saved','unchanged'].includes(status))throw Error('archive_not_saved');
      return reply({status,run_id:artifact.manifest.runId},200);
    } catch(err){return reply({error:err?.message==='request_conflict'?'request_conflict':'research_unavailable'},
      err?.message==='request_conflict'?409:503);}
  };
}
