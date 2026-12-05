import {buildStrategyResearch} from './handler.mjs';
const base=Deno.env.get('SUPABASE_URL'), anon=Deno.env.get('SUPABASE_ANON_KEY'), svc=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const service={apikey:svc||'',authorization:'Bearer '+svc};
Deno.serve(buildStrategyResearch({
  enabled:!!(base&&anon&&svc)&&Deno.env.get('CKQ_STRATEGY_RESEARCH_ENABLED')==='true',
  commit:Deno.env.get('CKQ_STRATEGY_MARKET_COMMIT'), marketSha:Deno.env.get('CKQ_STRATEGY_MARKET_SHA256'),
  engineSha:Deno.env.get('CKQ_STRATEGY_ENGINE_SHA256'), fetch, now:()=>Date.now(),
  async authenticate(authorization:string){
    const r=await fetch(base+'/auth/v1/user',{headers:{apikey:anon||'',authorization},signal:AbortSignal.timeout(5000)});
    if([401,403,404].includes(r.status))return null;
    if(!r.ok)throw Error('auth_unavailable');
    return r.json();
  },
  async archive(raw:Uint8Array,hash:string){
    const url=base+'/storage/v1/object/ckq-strategy-source-private/'+hash+'.js';
    const r=await fetch(url,{method:'POST',headers:{...service,'content-type':'application/octet-stream','x-upsert':'false'},
      body:raw,signal:AbortSignal.timeout(12000)});
    if(r.ok)return;
    if(r.status!==400&&r.status!==409)throw Error('snapshot_failed');
    // Only treat a verified byte-identical object as an idempotent success.
    const old=await fetch(base+'/storage/v1/object/authenticated/ckq-strategy-source-private/'+hash+'.js',
      {headers:service,signal:AbortSignal.timeout(12000)});
    if(!old.ok||Number(old.headers.get('content-length'))>18000000)throw Error('snapshot_failed');
    const saved=await old.arrayBuffer();
    const sum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',saved)),b=>b.toString(16).padStart(2,'0')).join('');
    if(saved.byteLength!==raw.length||sum!==hash)throw Error('snapshot_failed');
  },
  async append(artifact:unknown){
    const r=await fetch(base+'/rest/v1/rpc/ckq_append_strategy_replay',{method:'POST',
      headers:{...service,'content-type':'application/json'},body:JSON.stringify({p_artifact:artifact}),
      signal:AbortSignal.timeout(10000)});
    const data=await r.json();
    if(!r.ok)throw Error((data?.message==='request_conflict'||data?.code==='23505')?'request_conflict':'append_failed');
    return data;
  }
}));
