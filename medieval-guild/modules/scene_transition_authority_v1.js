// scene_transition_authority_v1 — 장면 이동/스토리 권한 순수 FSM (import 0)
// 닷 통합검수 8197358335 P0 대응 계약. 본편 이동·저장·렌더는 host(CHOCO) 실행.
// 관광은 preview만, 실제 여정은 진행도 완성+저장 성공일 때만 commit 후보가 된다.
// verified/applied=false. 토큰/체크섬은 위조 방지용 암호가 아니라 경합 식별용이다.
export const MODULE_ID='scene_transition_authority_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'lifecycle',deps:Object.freeze([])});
const CAP=512;
const isPlain=v=>{if(!v||typeof v!=='object'||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);return p===Object.prototype||p===null;};
function snap(v,depth=0){
  if(depth>6)throw 0;
  if(v===null||typeof v==='string'||typeof v==='boolean')return v;
  if(typeof v==='number'){if(!Number.isFinite(v))throw 0;return v;}
  if(Array.isArray(v)){if(v.length>64)throw 0;const o=[];for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!('value'in d))throw 0;o.push(snap(d.value,depth+1));}return o;}
  if(isPlain(v)){const o={};for(const k of Object.keys(v)){if(k==='__proto__'||k==='constructor'||k==='prototype')throw 0;const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!('value'in d))throw 0;o[k]=snap(d.value,depth+1);}return o;}
  throw 0;
}
const canon=v=>JSON.stringify(v,(k,val)=>isPlain(val)?Object.fromEntries(Object.keys(val).sort().map(x=>[x,val[x]])):val);
const idOk=v=>typeof v==='string'&&v.length>=1&&v.length<=64&&!/[\u0000-\u001f]/.test(v);
const intOk=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
const numOk=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
const fnv=s=>{let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}return h.toString(16).padStart(8,'0');};
const KINDS=['sightseeing','journey','door'];
const ZONES=['outer','inner','audience','interior','field'];
function storyOk(s){
  return isPlain(s)&&intOk(s.act,1,9)&&intOk(s.stage,0,99)
    &&typeof s.princessOrderReceipt==='boolean'&&typeof s.investitureReceipt==='boolean'
    &&typeof s.royalOrderRevealed==='boolean';
}
function beginOk(b){
  return isPlain(b)&&idOk(b.attemptId)&&KINDS.includes(b.kind)&&idOk(b.fromScene)&&idOk(b.toScene)
    &&ZONES.includes(b.toZone)&&idOk(b.poiId)&&numOk(b.distance,0,1e6)&&numOk(b.maxDistance,0,1e6)
    &&intOk(b.sceneGeneration,0,1e12)&&intOk(b.nowMs,0,1e15)&&intOk(b.timeoutMs,1,600000)
    &&isPlain(b.progress)&&intOk(b.progress.done,0,10000)&&intOk(b.progress.total,1,10000)&&b.progress.done<=b.progress.total
    &&storyOk(b.story)&&typeof b.saveRequired==='boolean'&&idOk(b.returnPoiId);
}
function checkOk(c){
  return isPlain(c)&&idOk(c.attemptId)&&idOk(c.token)&&intOk(c.nowMs,0,1e15)&&idOk(c.poiId)
    &&numOk(c.distance,0,1e6)&&intOk(c.sceneGeneration,0,1e12)
    &&['ok','failed','unknown','not_required'].includes(c.saveResult)
    &&typeof c.permission==='boolean'&&storyOk(c.story);
}
// 스토리 권한: 내성/알현실은 2막 stage03 공주 명령서+서임 receipt 전 잠금.
// 왕 명령서는 그 receipt 전 공개 상태면 거부(공개 시점 보존).
function storyGate(toZone,story){
  const receipted=story.act>=2&&story.stage>=3&&story.princessOrderReceipt&&story.investitureReceipt;
  if(story.royalOrderRevealed&&!receipted)return 'ORDER_REVEALED_EARLY';
  if((toZone==='inner'||toZone==='audience')&&!receipted)return 'INNER_LOCKED';
  return null;
}
export function createSceneTransitionAuthority(){
  let disposed=false,busy=false,gen=0,seq=0,revision=0;
  let active=null; // {begin,token,phase:'begun'|'responded',deadline}
  const committed=new Map(); // attemptId -> {key,result}
  const guard=fn=>raw=>{
    if(disposed)return{ok:false,reason:'DISPOSED'};
    if(busy)return{ok:false,reason:'REENTRANT'};
    busy=true;const g=gen;
    try{const r=fn(raw);if(g!==gen||disposed)return{ok:false,reason:'DISPOSED'};return r;}
    finally{busy=false;}
  };
  const parse=(raw,okFn)=>{let v;try{v=snap(raw);}catch{return null;}return okFn(v)?v:null;};

  function begin(raw){
    const b=parse(raw,beginOk);if(!b)return{ok:false,reason:'INVALID_INPUT'};
    const key=canon(b);
    const done=committed.get(b.attemptId);
    if(done)return done.key===key?{...structuredClone(done.result),replay:true}:{ok:false,reason:'ATTEMPT_CONFLICT'};
    if(active){
      // 반복 E/재전송: 같은 시도·같은 POI면 기존 토큰 반환(새 시도 만들지 않음)
      if(active.begin.attemptId===b.attemptId)
        return active.key===key?{ok:true,attemptId:b.attemptId,token:active.token,phase:active.phase,replay:true}:{ok:false,reason:'ATTEMPT_CONFLICT'};
      if(b.nowMs<=active.deadline)return{ok:false,reason:'ATTEMPT_IN_PROGRESS',activeAttemptId:active.begin.attemptId};
      active=null; // 만료된 시도는 폐기 후 새 시도 허용
    }
    if(b.distance>b.maxDistance)return{ok:false,reason:'TOO_FAR'};
    const gate=storyGate(b.toZone,b.story);if(gate)return{ok:false,reason:gate};
    if(b.kind==='sightseeing'){
      if(b.progress.done>=b.progress.total)return{ok:false,reason:'USE_JOURNEY'};
      if(b.toZone==='inner'||b.toZone==='audience')return{ok:false,reason:'INNER_LOCKED'};
    }
    if(b.kind==='journey'){
      if(b.progress.done<b.progress.total)return{ok:false,reason:'PROGRESS_INCOMPLETE',done:b.progress.done,total:b.progress.total};
      if(!b.saveRequired)return{ok:false,reason:'SAVE_REQUIRED'};
    }
    seq++;revision++;
    const token='st'+seq.toString(36)+'-'+fnv(key+seq);
    active={begin:b,key,token,phase:'begun',deadline:b.nowMs+b.timeoutMs};
    return{ok:true,attemptId:b.attemptId,token,phase:'begun',
      mode:b.kind==='sightseeing'?'preview_only':'pending_save',
      unlocks:[],verified:false,applied:false};
  }

  // respond/commit 공통 재검증: 토큰·만료·POI·거리·세대·허가·스토리·저장 결과
  function revalidate(c,needPhase){
    if(!active)return{ok:false,reason:'NO_ACTIVE_ATTEMPT'};
    if(active.begin.attemptId!==c.attemptId)return{ok:false,reason:'ATTEMPT_MISMATCH'};
    if(active.token!==c.token)return{ok:false,reason:'TOKEN_MISMATCH'};
    if(active.phase!==needPhase)return{ok:false,reason:'PHASE_MISMATCH',phase:active.phase};
    if(c.nowMs<active.begin.nowMs)return{ok:false,reason:'TIME_REGRESSION'};
    if(c.nowMs>active.deadline){active=null;return{ok:false,reason:'TIMEOUT'};}
    if(c.poiId!==active.begin.poiId)return{ok:false,reason:'POI_CHANGED'};
    if(c.distance>active.begin.maxDistance)return{ok:false,reason:'TOO_FAR'};
    if(c.sceneGeneration!==active.begin.sceneGeneration)return{ok:false,reason:'SCENE_GENERATION_CHANGED'};
    if(!c.permission)return{ok:false,reason:'PERMISSION_DENIED'};
    const gate=storyGate(active.begin.toZone,c.story);if(gate)return{ok:false,reason:gate};
    // 스토리 receipt가 begin 이후 사라지면(롤백/위조) 거부
    if(active.begin.story.princessOrderReceipt&&!c.story.princessOrderReceipt)return{ok:false,reason:'RECEIPT_LOST'};
    if(active.begin.story.investitureReceipt&&!c.story.investitureReceipt)return{ok:false,reason:'RECEIPT_LOST'};
    if(active.begin.saveRequired&&c.saveResult!=='ok'){
      // 저장 실패/미확인은 성공으로 처리하지 않고 시도를 종료한다
      active=null;return{ok:false,reason:c.saveResult==='unknown'?'SAVE_UNKNOWN':'SAVE_FAILED'};
    }
    if(!active.begin.saveRequired&&c.saveResult==='failed')return{ok:false,reason:'SAVE_FAILED'};
    return null;
  }

  function respond(raw){
    const c=parse(raw,checkOk);if(!c)return{ok:false,reason:'INVALID_INPUT'};
    const err=revalidate(c,'begun');if(err)return err;
    active.phase='responded';revision++;
    return{ok:true,attemptId:c.attemptId,phase:'responded',verified:false,applied:false};
  }

  function commit(raw){
    const c=parse(raw,checkOk);if(!c)return{ok:false,reason:'INVALID_INPUT'};
    const done=committed.get(c.attemptId);
    if(done)return{...structuredClone(done.result),replay:true};
    const err=revalidate(c,'responded');if(err)return err;
    const b=active.begin,activeKey=active.key;active=null;revision++;
    const sightseeing=b.kind==='sightseeing';
    const result={ok:true,attemptId:b.attemptId,kind:b.kind,
      mode:sightseeing?'preview_only':'journey_commit',
      fromScene:b.fromScene,toScene:b.toScene,toZone:b.toZone,
      // 관광은 거점/여정 해금 0. 실제 여정만 귀환 앵커를 확정한다.
      unlocks:sightseeing?[]:[b.toScene],
      returnAnchor:sightseeing?null:{scene:b.fromScene,poiId:b.returnPoiId},
      hostMust:['move_scene','persist_anchor','readback_verify'],
      verified:false,applied:false};
    committed.set(b.attemptId,{key:activeKey,result:structuredClone(result)});
    while(committed.size>CAP)committed.delete(committed.keys().next().value);
    return result;
  }

  function cancel(raw){
    const c=parse(raw,v=>isPlain(v)&&idOk(v.attemptId)&&idOk(v.token)&&intOk(v.nowMs,0,1e15));
    if(!c)return{ok:false,reason:'INVALID_INPUT'};
    if(committed.has(c.attemptId))return{ok:false,reason:'ALREADY_COMMITTED'};
    if(!active||active.begin.attemptId!==c.attemptId)return{ok:false,reason:'NO_ACTIVE_ATTEMPT'};
    if(active.token!==c.token)return{ok:false,reason:'TOKEN_MISMATCH'};
    active=null;revision++;
    return{ok:true,attemptId:c.attemptId,phase:'cancelled',verified:false,applied:false};
  }

  function serialize(){
    if(disposed)return{ok:false,reason:'DISPOSED'};
    const body={v:1,seq,revision,
      active:active?{begin:active.begin,key:active.key,token:active.token,phase:active.phase,deadline:active.deadline}:null,
      committed:[...committed.entries()].map(([id,e])=>({id,key:e.key,result:e.result}))};
    return{ok:true,snapshot:{...body,checksum:fnv(canon(body))}};
  }
  function restore(raw){
    const s=parse(raw,v=>isPlain(v)&&v.v===1&&intOk(v.seq,0,1e12)&&intOk(v.revision,0,1e12)
      &&(v.active===null||isPlain(v.active))&&Array.isArray(v.committed)&&v.committed.length<=CAP
      &&typeof v.checksum==='string');
    if(!s)return{ok:false,reason:'INVALID_INPUT'};
    const {checksum,...body}=s;
    if(fnv(canon(body))!==checksum)return{ok:false,reason:'CHECKSUM_MISMATCH'};
    if(s.revision<revision)return{ok:false,reason:'REVISION_REGRESSION'};
    // 원자 검증 후에만 교체
    let nextActive=null;
    if(s.active){
      const a=s.active;
      if(!beginOk(a.begin)||!idOk(a.token)||!['begun','responded'].includes(a.phase)
        ||!intOk(a.deadline,0,1e15)||a.key!==canon(a.begin))return{ok:false,reason:'INVALID_ACTIVE'};
      nextActive={begin:a.begin,key:a.key,token:a.token,phase:a.phase,deadline:a.deadline};
    }
    const nextCommitted=new Map();
    for(const e of s.committed){
      if(!isPlain(e)||!idOk(e.id)||typeof e.key!=='string'||!isPlain(e.result)||e.result.ok!==true
        ||e.result.attemptId!==e.id||nextCommitted.has(e.id))return{ok:false,reason:'INVALID_COMMITTED'};
      nextCommitted.set(e.id,{key:e.key,result:e.result});
    }
    if(nextActive&&nextCommitted.has(nextActive.begin.attemptId))return{ok:false,reason:'ACTIVE_ALREADY_COMMITTED'};
    seq=s.seq;revision=s.revision;active=nextActive;
    committed.clear();for(const [k,v] of nextCommitted)committed.set(k,v);
    return{ok:true,revision,verified:false,applied:false};
  }

  return{
    begin:guard(begin),respond:guard(respond),commit:guard(commit),cancel:guard(cancel),
    serialize,restore:guard(restore),
    dispose(){if(disposed)return{ok:true,already:true};disposed=true;gen++;active=null;return{ok:true};},
  };
}
