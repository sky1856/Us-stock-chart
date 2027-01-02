// asset_load_contract_v1 — 에셋 로딩 실패·재시도·degraded 순수 계약 (import 0)
// 닷 통합검수 8197358335 P0(공통 렌더/로딩) 대응: required/optional 의존성 분리,
// GLB 전부 실패해도 ready로 새지 않음(보이지 않는 콜라이더 금지), 재시도 상한·백오프,
// 세대(generation) 불일치 보고 거부, settle 정확히 1회. 실제 로딩·렌더는 host(CHOCO).
// verified/applied=false. 토큰은 위조 방지 암호가 아니라 경합 식별용이다.
export const MODULE_ID='asset_load_contract_v1';
export const MODULE_VERSION='1.1.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'lifecycle',deps:Object.freeze([])});
const isPlain=v=>{if(!v||typeof v!=='object'||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);return p===Object.prototype||p===null;};
function snap(v,depth=0){
  if(depth>6)throw 0;
  if(v===null||typeof v==='string'||typeof v==='boolean')return v;
  if(typeof v==='number'){if(!Number.isFinite(v))throw 0;return v;}
  if(Array.isArray(v)){if(v.length>256)throw 0;const o=[];for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!('value'in d))throw 0;o.push(snap(d.value,depth+1));}return o;}
  if(isPlain(v)){const o={};for(const k of Object.keys(v)){if(k==='__proto__'||k==='constructor'||k==='prototype')throw 0;const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!('value'in d))throw 0;o[k]=snap(d.value,depth+1);}return o;}
  throw 0;
}
const idOk=v=>typeof v==='string'&&v.length>=1&&v.length<=96&&!/[\u0000-\u001f]/.test(v);
const intOk=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
const fnv=s=>{let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}return h.toString(16).padStart(8,'0');};
// PointsMaterial opacity NaN P0 가드: 유한하지 않으면 fallback, 범위는 0..1로 고정.
export function sanitizeOpacity(v,fallback=1){
  const f=(typeof fallback==='number'&&Number.isFinite(fallback))?Math.min(1,Math.max(0,fallback)):1;
  if(typeof v!=='number'||!Number.isFinite(v))return f;
  return Math.min(1,Math.max(0,v));
}
function planOk(p){
  if(!isPlain(p)||!idOk(p.sceneId)||!intOk(p.generation,0,1e12)||!intOk(p.nowMs,0,1e15))return false;
  if(!intOk(p.maxRetries,0,5)||!intOk(p.baseDelayMs,1,60000)||!intOk(p.maxDelayMs,1,300000)||p.maxDelayMs<p.baseDelayMs)return false;
  if(!Array.isArray(p.assets)||p.assets.length<1||p.assets.length>256)return false;
  const seen=new Set();
  for(const a of p.assets){
    if(!isPlain(a)||!idOk(a.id)||!['required','optional'].includes(a.kind))return false;
    if(a.fallbackId!==undefined&&!idOk(a.fallbackId))return false;
    if(seen.has(a.id))return false;seen.add(a.id);
  }
  return p.assets.some(a=>a.kind==='required');
}
const planFingerprint=p=>fnv(JSON.stringify([p.sceneId,p.generation,p.maxRetries,p.baseDelayMs,p.maxDelayMs,p.assets.map(a=>[a.id,a.kind,a.fallbackId||null])]));
export function createAssetLoadContract(){
  let disposed=false,busy=false,seq=0;
  let active=null; // {sceneId,generation,token,maxRetries,baseDelayMs,maxDelayMs,assets:Map,settled:null|{status,...}}
  const guard=fn=>raw=>{
    if(disposed)return{ok:false,reason:'DISPOSED'};
    if(busy)return{ok:false,reason:'REENTRANT'};
    busy=true;
    try{let v;try{v=snap(raw);}catch{return{ok:false,reason:'INVALID_INPUT'};}return fn(v);}
    finally{busy=false;}
  };
  function statusOf(){
    const req=[...active.assets.values()].filter(a=>a.kind==='required');
    const opt=[...active.assets.values()].filter(a=>a.kind==='optional');
    const reqFailed=req.filter(a=>a.state==='exhausted').map(a=>a.id);
    const degraded=opt.filter(a=>a.state==='exhausted'||a.state==='degraded').map(a=>a.id);
    const fallbacks=opt.filter(a=>(a.state==='exhausted'||a.state==='degraded')&&a.fallbackId).map(a=>({id:a.id,fallbackId:a.fallbackId}));
    const pending=[...active.assets.values()].filter(a=>a.state==='pending'||a.state==='retry_wait').map(a=>a.id);
    let status='loading';
    if(reqFailed.length)status='blocked';
    else if(req.every(a=>a.state==='loaded')&&pending.length===0)status=degraded.length?'ready_degraded':'ready';
    return{status,ready:status==='ready'||status==='ready_degraded',
      enableColliders:status==='ready'||status==='ready_degraded',
      degraded,fallbacks,pending,blockedBy:reqFailed};
  }
  function settleIfTerminal(){
    const s=statusOf();
    if((s.status==='ready'||s.status==='ready_degraded'||s.status==='blocked')&&!active.settled){
      active.settled={...s,settleCount:1,token:active.token,sceneId:active.sceneId,generation:active.generation};
    }
    return active.settled?{...active.settled,replay:false}:s;
  }
  const plan=guard(p=>{
    if(!planOk(p))return{ok:false,reason:'INVALID_PLAN'};
    const fingerprint=planFingerprint(p);
    if(active&&!active.settled){
      if(active.sceneId===p.sceneId&&active.generation===p.generation){
        if(active.fingerprint!==fingerprint)return{ok:false,reason:'PLAN_CONFLICT'};
        return{ok:true,replay:true,token:active.token,...statusOf()};
      }
      return{ok:false,reason:'PLAN_IN_PROGRESS'};
    }
    if(active&&active.settled&&active.sceneId===p.sceneId&&p.generation<=active.generation){
      if(p.generation===active.generation&&active.fingerprint===fingerprint)
        return{ok:true,replay:true,token:active.token,...active.settled};
      return{ok:false,reason:'STALE_GENERATION'};
    }
    seq++;
    const token='alc-'+fnv(p.sceneId+'|'+p.generation+'|'+seq);
    active={sceneId:p.sceneId,generation:p.generation,token,fingerprint,maxRetries:p.maxRetries,
      baseDelayMs:p.baseDelayMs,maxDelayMs:p.maxDelayMs,settled:null,
      assets:new Map(p.assets.map(a=>[a.id,{id:a.id,kind:a.kind,fallbackId:a.fallbackId||null,state:'pending',attempts:0,lastResult:null,retryAtMs:null}]))};
    return{ok:true,replay:false,token,...statusOf()};
  });
  const report=guard(r=>{
    if(!active)return{ok:false,reason:'NO_PLAN'};
    if(!isPlain(r)||!idOk(r.token)||!idOk(r.assetId)||!intOk(r.generation,0,1e12)||!intOk(r.nowMs,0,1e15)
      ||!['loaded','failed','degraded'].includes(r.result))return{ok:false,reason:'INVALID_REPORT'};
    if(r.token!==active.token)return{ok:false,reason:'TOKEN_MISMATCH'};
    if(r.generation!==active.generation)return{ok:false,reason:'STALE_GENERATION'};
    const a=active.assets.get(r.assetId);
    if(!a)return{ok:false,reason:'UNKNOWN_ASSET'};
    if(active.settled)return{ok:true,replay:true,...active.settled};
    if(a.state==='loaded'||a.state==='exhausted'||a.state==='degraded'){
      if(a.lastResult===r.result)return{ok:true,replay:true,...statusOf()};
      return{ok:false,reason:'RESULT_CONFLICT'};
    }
    if(a.state==='retry_wait'&&r.result!=='loaded'&&r.nowMs<a.retryAtMs)
      return{ok:false,reason:'RETRY_NOT_DUE',retry:{assetId:a.id,attempt:a.attempts,retryAtMs:a.retryAtMs},...statusOf()};
    a.attempts++;a.lastResult=r.result;a.retryAtMs=null;
    if(r.result==='loaded'){a.state='loaded';return{ok:true,replay:false,...settleIfTerminal()};}
    if(r.result==='degraded'&&a.kind==='optional'){a.state='degraded';return{ok:true,replay:false,...settleIfTerminal()};}
    // failed (또는 required의 degraded는 실패로 취급: 필수 에셋은 degraded로 ready 불가)
    if(a.attempts>active.maxRetries){a.state='exhausted';return{ok:true,replay:false,...settleIfTerminal()};}
    a.state='retry_wait';
    const delay=Math.min(active.maxDelayMs,active.baseDelayMs*2**(a.attempts-1));
    a.retryAtMs=r.nowMs+delay;return{ok:true,replay:false,retry:{assetId:a.id,attempt:a.attempts,delayMs:delay,retryAtMs:a.retryAtMs},...statusOf()};
  });
  const snapshotInner=guard(()=>{
    if(!active)return{ok:false,reason:'NO_PLAN'};
    return{ok:true,token:active.token,sceneId:active.sceneId,generation:active.generation,
      ...(active.settled?{...active.settled}:statusOf())};
  });
  const snapshot=(raw={})=>snapshotInner(raw);
  const dispose=()=>{disposed=true;active=null;return{ok:true};};
  return Object.freeze({plan,report,snapshot,dispose});
}
