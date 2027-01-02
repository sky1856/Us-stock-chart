// dark_salt_dog_companion_ai_v1 — 동행 강아지 경량 의도 AI (순수 로직, import 0)
// host가 이동/애니메이션/사운드를 실행한다. verified/applied=false.
// 정책(명시): ①발견 원장(discoveries)은 정확히 최대 512건, 절대 축출하지 않는다.
//   원장이 가득 차면 새 보물은 짖지 않는다(기존 발견 재짖음 금지 우선). host 공개 후 fetch 명령은 별개로 동작한다.
// ②bark/fetch 의도는 골동품·아이템을 직접 획득시키지 않는다. 획득은 host의 별도 검증 흐름 몫이다.
// ③exact replay는 sideEffect=false로 반환된다. host는 sideEffect=true인 결과만 실행해야 하며,
//   replay 결과를 재실행하면 안 된다. receipt 창(512 tick)을 벗어난 옛 tick은 TICK_REGRESSION으로
//   거부되어 부작용이 재실행되지 않는다.
// ④receipt key는 입력 canon의 SHA-256 압축 서명(sig)이다. 저장/복구 한계는 동일하다.
// ⑤SNAPSHOT_MAX=524288은 최악 경우(발견 512×64자 전부 quote/backslash JSON escape +
//   receipt 512×(sig/chain/discDigest 각 64+target escape+13자리 tick)) 상한보다 크다.
//   update는 전체 snapshot을 deep copy·직렬화하지 않고 증분 바이트 계측(scalar delta+
//   신규 receipt/discovery 길이-축출 receipt 길이+checkpoint delta)으로 commit 전
//   projected 크기를 검사해 초과 시 무변경 거부하므로 성공한 상태는 항상 저장·복구 가능하다.
// ⑥장기 이력 무결성: receipt마다 discDigest/discCount를 기록하고
//   chain=SHA256(prevChain+sig+canon(result)+discDigest)로 묶는다. discDigest는 발견 순서
//   해시 체인(SHA256(prevDiscDigest+targetId), bark에서만 전이)이다. receipt 축출 시
//   checkpoint{revision,chain,discDigest,discCount}가 축출 경계를 보존하고, 복구는
//   보존 원장(discoveries) prefix digest=checkpoint.discDigest, suffix=보존 bark 순서,
//   첫 보존 receipt chain이 checkpoint.chain에서 이어지는지를 함께 검증한다.
//   따라서 축출된 발견을 빼거나 가짜를 넣거나 순서를 바꾸면 복구가 거부된다.
// ⑦권위 구분: 무키 SHA는 권위 인증이 아니다. 전체 재계산 위조는 막지 못하므로
//   serialize가 돌려주는 anchor{chain,discDigest,checkpointChain,checkpointDiscDigest,
//   snapshotDigest}를 host가 snapshot과 분리된 권위 저장소에 보관하고 restore에
//   expected{revision,anchor}로 제시해야 한다(revision>0에서 anchor 필수).
//   anchor 대조 성공은 anchorChecked=true일 뿐 authorityVerified는 항상 false이며,
//   권위 보장은 host 저장소의 몫이다. verified/applied=false도 그대로다.
export const MODULE_ID='dark_salt_dog_companion_ai_v1';
export const MODULE_VERSION='1.3.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'lifecycle',deps:Object.freeze([])});
const CAP=512,DISCOVERY_CAP=512,MAXD=1000,SNAPSHOT_MAX=524288,TICK_MAX=1e12;
const isPlain=v=>{if(!v||typeof v!=='object'||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);return p===Object.prototype||p===null;};
function snap(v,depth=0){
  if(depth>6)throw 0;
  if(v===null||typeof v==='boolean')return v;
  if(typeof v==='string'){if(v.length>1024)throw 0;return v;}
  if(typeof v==='number'){if(!Number.isFinite(v))throw 0;return v;}
  if(Array.isArray(v)){if(v.length>512)throw 0;const o=[];for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!('value'in d))throw 0;o.push(snap(d.value,depth+1));}return o;}
  if(isPlain(v)){const ks=Object.keys(v);if(ks.length>32)throw 0;const o={};for(const k of ks){if(k==='__proto__'||k==='constructor'||k==='prototype')throw 0;const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!('value'in d))throw 0;o[k]=snap(d.value,depth+1);}return o;}
  throw 0;
}
const canon=v=>JSON.stringify(v,(k,val)=>isPlain(val)?Object.fromEntries(Object.keys(val).sort().map(x=>[x,val[x]])):val);
const num=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
const intIn=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
const idOk=v=>typeof v==='string'&&v.length>=1&&v.length<=64&&!/[\u0000-\u001f]/.test(v);
const deepCopy=v=>JSON.parse(JSON.stringify(v));
function deepFreeze(v){if(v&&typeof v==='object'){for(const k of Object.keys(v))deepFreeze(v[k]);Object.freeze(v);}return v;}
// SHA-256 (순수 JS, 동기) — receipt 압축 서명용
function sha256(ascii){
  const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const bytes=new TextEncoder().encode(ascii);
  const bitLen=bytes.length*8;
  const withPad=new Uint8Array((((bytes.length+9+63)>>6)<<6));
  withPad.set(bytes);withPad[bytes.length]=0x80;
  const dv=new DataView(withPad.buffer);
  dv.setUint32(withPad.length-4,bitLen>>>0);
  dv.setUint32(withPad.length-8,Math.floor(bitLen/4294967296));
  let h=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const w=new Uint32Array(64),rotr=(x,n)=>(x>>>n)|(x<<(32-n));
  for(let off=0;off<withPad.length;off+=64){
    for(let i=0;i<16;i++)w[i]=dv.getUint32(off+i*4);
    for(let i=16;i<64;i++){const s0=rotr(w[i-15],7)^rotr(w[i-15],18)^(w[i-15]>>>3),s1=rotr(w[i-2],17)^rotr(w[i-2],19)^(w[i-2]>>>10);w[i]=(w[i-16]+s0+w[i-7]+s1)>>>0;}
    let[a,b,c,d,e,f,g,hh]=h;
    for(let i=0;i<64;i++){
      const S1=rotr(e,6)^rotr(e,11)^rotr(e,25),ch=(e&f)^(~e&g),t1=(hh+S1+ch+K[i]+w[i])>>>0;
      const S0=rotr(a,2)^rotr(a,13)^rotr(a,22),mj=(a&b)^(a&c)^(b&c),t2=(S0+mj)>>>0;
      hh=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;
    }
    h=[(h[0]+a)>>>0,(h[1]+b)>>>0,(h[2]+c)>>>0,(h[3]+d)>>>0,(h[4]+e)>>>0,(h[5]+f)>>>0,(h[6]+g)>>>0,(h[7]+hh)>>>0];
  }
  return h.map(x=>x.toString(16).padStart(8,'0')).join('');
}
const GENESIS_DISC=sha256('disc-genesis');
const genesisCheckpoint=()=>({revision:0,chain:'genesis',discDigest:GENESIS_DISC,discCount:0});
const isHex64=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
// host가 권위 저장소에 분리 보관할 anchor. snapshot 자체에서 재계산 가능하므로
// anchor를 snapshot과 같은 비권위 장소에 두면 위조 방지가 되지 않는다(정책 ⑦).
function anchorOf(s){
  const last=s.receipts[s.receipts.length-1];
  return{chain:last?last.chain:'genesis',discDigest:last?last.discDigest:GENESIS_DISC,
    checkpointChain:s.checkpoint.chain,checkpointDiscDigest:s.checkpoint.discDigest,
    snapshotDigest:sha256(canon(s))};
}
function validateTick(s){
  if(!isPlain(s))return false;
  if(!intIn(s.tick,0,TICK_MAX))return false;
  if(!num(s.dt,0,1))return false;
  if(!isPlain(s.player)||!num(s.player.x,-MAXD,MAXD)||!num(s.player.z,-MAXD,MAXD)||typeof s.player.alive!=='boolean')return false;
  if(!isPlain(s.dog)||!num(s.dog.x,-MAXD,MAXD)||!num(s.dog.z,-MAXD,MAXD)||!num(s.dog.hp,0,1))return false;
  if(!Array.isArray(s.threats)||s.threats.length>64)return false;
  for(const t of s.threats){if(!isPlain(t)||!idOk(t.id)||!num(t.x,-MAXD,MAXD)||!num(t.z,-MAXD,MAXD)||!num(t.power,0,10)||typeof t.alive!=='boolean')return false;}
  if(s.treasure!==null){const t=s.treasure;if(!isPlain(t)||!idOk(t.id)||!num(t.x,-MAXD,MAXD)||!num(t.z,-MAXD,MAXD)||typeof t.hidden!=='boolean')return false;}
  if(!['none','come','stay','fetch','pet'].includes(s.command))return false;
  if(typeof s.inCombat!=='boolean'||typeof s.safeZone!=='boolean')return false;
  return true;
}
// action -> 허용 reason 집합 / targetId 규칙(null 전용 또는 id 필수). 획득 계열 action은 존재하지 않는다.
const ACTION_RULES={
  wait:{reasons:['down'],target:'null'},
  flee_to_player:{reasons:['danger'],target:'null'},
  stay:{reasons:['command','staying'],target:'null'},
  come:{reasons:['command'],target:'null'},
  wag:{reasons:['command'],target:'null'},
  fetch:{reasons:['command'],target:'id'},
  bark_treasure:{reasons:['treasure'],target:'id'},
  teleport_catchup:{reasons:['far'],target:'null'},
  follow:{reasons:['follow'],target:'null'},
  guard:{reasons:['guard'],target:'null'},
  idle:{reasons:['idle'],target:'null'},
};
const exactKeys=(o,ks)=>isPlain(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.prototype.hasOwnProperty.call(o,k));
function validateSnapshot(s){
  if(!exactKeys(s,['v','affection','lastTick','revision','barkCd','stayUntil','discoveries','receipts','checkpoint']))return false;
  if(s.v!==4)return false;
  if(JSON.stringify(s).length>SNAPSHOT_MAX)return false;
  if(!num(s.affection,0,1))return false;
  if(!intIn(s.lastTick,-1,TICK_MAX)||!intIn(s.revision,0,TICK_MAX+1))return false;
  if(!intIn(s.barkCd,0,TICK_MAX+300)||!intIn(s.stayUntil,-1,TICK_MAX+600))return false;
  if(!Array.isArray(s.discoveries)||s.discoveries.length>DISCOVERY_CAP)return false;
  if(!s.discoveries.every(idOk)||new Set(s.discoveries).size!==s.discoveries.length)return false;
  if(!Array.isArray(s.receipts)||s.receipts.length>CAP)return false;
  const cp=s.checkpoint;
  if(!exactKeys(cp,['revision','chain','discDigest','discCount']))return false;
  if(!intIn(cp.revision,0,TICK_MAX+1)||!intIn(cp.discCount,0,DISCOVERY_CAP))return false;
  if(!isHex64(cp.discDigest))return false;
  if(cp.revision===0){if(cp.chain!=='genesis'||cp.discCount!==0||cp.discDigest!==GENESIS_DISC)return false;}
  else if(!isHex64(cp.chain))return false;
  if(s.revision===0){
    return s.lastTick===-1&&s.affection===0.3&&s.barkCd===0&&s.stayUntil===-1&&s.discoveries.length===0&&s.receipts.length===0&&cp.revision===0;
  }
  if(s.lastTick<0)return false;
  if(s.receipts.length!==Math.min(s.revision,CAP))return false;
  // checkpoint는 정확히 축출 경계(첫 보존 receipt의 직전 revision)여야 한다.
  if(cp.revision!==s.revision-s.receipts.length)return false;
  // 보존 원장 prefix(축출된 발견들)가 checkpoint digest와 일치해야 한다.
  if(cp.discCount>s.discoveries.length)return false;
  {let d=GENESIS_DISC;for(let i=0;i<cp.discCount;i++)d=sha256(d+s.discoveries[i]);if(d!==cp.discDigest)return false;}
  if(s.barkCd>s.lastTick+300||(s.barkCd!==0&&s.barkCd<300))return false;
  if(s.stayUntil>s.lastTick+600)return false;
  if(s.discoveries.length>0&&s.barkCd===0)return false;
  const disc=new Set(s.discoveries),sigs=new Set(),barkOrder=[];
  let prevTick=-1,prevAffection=null,lastBarkTick=null,stayState=null;
  let prevChain=cp.chain,prevDiscDigest=cp.discDigest,prevDiscCount=cp.discCount;
  const firstRevision=s.revision-s.receipts.length+1;
  for(let i=0;i<s.receipts.length;i++){
    const r=s.receipts[i];
    if(!exactKeys(r,['tick','sig','result','chain','discDigest','discCount']))return false;
    if(!intIn(r.tick,0,TICK_MAX)||r.tick<=prevTick||r.tick>s.lastTick)return false;
    prevTick=r.tick;
    if(!isHex64(r.sig)||sigs.has(r.sig))return false;
    sigs.add(r.sig);
    const res=r.result;
    if(!exactKeys(res,['ok','intent','reason','affection','revision','sideEffect','verified','applied']))return false;
    if(res.ok!==true||res.sideEffect!==true||res.verified!==false||res.applied!==false)return false;
    if(res.revision!==firstRevision+i)return false;
    if(!num(res.affection,0,1)||Math.abs(res.affection*1e6-Math.round(res.affection*1e6))>1e-6)return false;
    if(prevAffection===null){
      if(firstRevision===1&&(res.affection<0.3||res.affection>0.3+0.0501+1e-9))return false;
    }else if(res.affection<prevAffection||res.affection>prevAffection+0.0501+1e-9)return false;
    prevAffection=res.affection;
    if(!exactKeys(res.intent,['action','targetId']))return false;
    const rule=ACTION_RULES[res.intent.action];
    if(!rule||!rule.reasons.includes(res.reason))return false;
    if(rule.target==='null'){if(res.intent.targetId!==null)return false;}
    else if(!idOk(res.intent.targetId))return false;
    const isBark=res.intent.action==='bark_treasure';
    if(isBark){
      if(barkOrder.includes(res.intent.targetId)||!disc.has(res.intent.targetId))return false;
      barkOrder.push(res.intent.targetId);lastBarkTick=r.tick;
    }
    // discDigest/discCount 전이: bark에서만 정확히 한 건 늘고 digest가 이어져야 한다.
    if(!isHex64(r.discDigest)||!intIn(r.discCount,0,DISCOVERY_CAP))return false;
    if(isBark){
      if(r.discCount!==prevDiscCount+1||r.discDigest!==sha256(prevDiscDigest+res.intent.targetId))return false;
    }else if(r.discCount!==prevDiscCount||r.discDigest!==prevDiscDigest)return false;
    prevDiscDigest=r.discDigest;prevDiscCount=r.discCount;
    if(res.intent.action==='stay'&&res.reason==='command')stayState={kind:'stay',tick:r.tick};
    if(res.intent.action==='come')stayState={kind:'come',tick:r.tick};
    if(!isHex64(r.chain))return false;
    // 첫 보존 receipt도 checkpoint.chain에서 이어져야 한다(축출 경계 검증).
    if(r.chain!==sha256(prevChain+r.sig+canon(res)+r.discDigest))return false;
    prevChain=r.chain;
  }
  if(prevTick!==s.lastTick)return false;
  if(+s.affection.toFixed(6)!==prevAffection)return false;
  // 보존 원장 전체 = checkpoint prefix + 보존 bark 순서(suffix), 최종 digest 일치.
  if(s.discoveries.length!==cp.discCount+barkOrder.length)return false;
  for(let i=0;i<barkOrder.length;i++)if(s.discoveries[cp.discCount+i]!==barkOrder[i])return false;
  {let d=GENESIS_DISC;for(const id of s.discoveries)d=sha256(d+id);if(d!==prevDiscDigest)return false;}
  const firstTick=s.receipts[0].tick;
  if(firstRevision===1){
    if(lastBarkTick===null&&s.barkCd!==0)return false;
    if(!stayState&&s.stayUntil!==-1)return false;
  }
  if(lastBarkTick!==null){if(s.barkCd!==lastBarkTick+300)return false;}
  else if(s.barkCd!==0&&s.barkCd-300>=firstTick)return false;
  if(stayState){if(stayState.kind==='stay'?s.stayUntil!==stayState.tick+600:s.stayUntil!==-1)return false;}
  else if(s.stayUntil!==-1&&s.stayUntil-600>=firstTick)return false;
  return true;
}
export function createDogCompanionAI(){
  let disposed=false,busy=false,gen=0;
  let st={affection:0.3,lastTick:-1,revision:0,barkCd:0,stayUntil:-1,discoveries:new Set(),receipts:new Map(),
    checkpoint:genesisCheckpoint(),discDigest:GENESIS_DISC,lastChain:'genesis',bytes:0};
  const snapshotObject=()=>({v:4,affection:st.affection,lastTick:st.lastTick,revision:st.revision,barkCd:st.barkCd,stayUntil:st.stayUntil,
    discoveries:[...st.discoveries],
    receipts:[...st.receipts.entries()].map(([t,r])=>({tick:t,sig:r.sig,result:deepCopy(r.result),chain:r.chain,discDigest:r.discDigest,discCount:r.discCount})),
    checkpoint:{...st.checkpoint}});
  st.bytes=JSON.stringify(snapshotObject()).length;
  const jsonLen=v=>JSON.stringify(v).length;
  function update(raw){
    if(disposed)return{ok:false,reason:'DISPOSED'};
    if(busy)return{ok:false,reason:'REENTRANT'};
    busy=true;const g=gen;
    try{
      let s;try{s=snap(raw);}catch{return{ok:false,reason:'INVALID_INPUT'};}
      if(g!==gen||disposed)return{ok:false,reason:'DISPOSED'};
      if(!validateTick(s))return{ok:false,reason:'INVALID_INPUT'};
      const sig=sha256(canon(s));
      const prev=st.receipts.get(s.tick);
      if(prev)return prev.sig===sig?deepFreeze({...deepCopy(prev.result),sideEffect:false,replay:true}):{ok:false,reason:'TICK_CONFLICT'};
      if(s.tick<=st.lastTick)return{ok:false,reason:'TICK_REGRESSION'};
      if(st.revision>=Number.MAX_SAFE_INTEGER-1)return{ok:false,reason:'REVISION_EXHAUSTED'};
      // decide (priority: dead/flee > command > treasure bark > follow/idle)
      // commit 전에는 st를 건드리지 않는다(사전검사 실패 시 무변경·atomic).
      const dx=s.player.x-s.dog.x,dz=s.player.z-s.dog.z,distP=Math.hypot(dx,dz);
      let intent,reason;
      let newAffection=st.affection,newBarkCd=st.barkCd,newStayUntil=st.stayUntil,discoveryAdd=null;
      const threat=s.threats.filter(t=>t.alive).map(t=>({t,d:Math.hypot(t.x-s.dog.x,t.z-s.dog.z)})).sort((a,b)=>a.d-b.d)[0];
      if(!s.player.alive||s.dog.hp<=0){intent={action:'wait',targetId:null};reason='down';}
      else if(threat&&threat.d<6&&(s.dog.hp<0.35||threat.t.power>=3)&&!s.safeZone){intent={action:'flee_to_player',targetId:null};reason='danger';}
      else if(s.command==='stay'){newStayUntil=s.tick+600;intent={action:'stay',targetId:null};reason='command';}
      else if(s.command==='come'){newStayUntil=-1;intent={action:'come',targetId:null};reason='command';}
      else if(s.command==='pet'){newAffection=Math.min(1,st.affection+0.05);intent={action:'wag',targetId:null};reason='command';}
      else if(s.command==='fetch'&&s.treasure&&!s.treasure.hidden){intent={action:'fetch',targetId:s.treasure.id};reason='command';}
      else if(s.tick<=st.stayUntil&&s.command!=='come'){intent={action:'stay',targetId:null};reason='staying';}
      else if(s.treasure&&s.treasure.hidden&&!st.discoveries.has(s.treasure.id)&&st.discoveries.size<DISCOVERY_CAP&&Math.hypot(s.treasure.x-s.dog.x,s.treasure.z-s.dog.z)<=12&&s.tick>=st.barkCd){
        discoveryAdd=s.treasure.id;
        newBarkCd=s.tick+300;intent={action:'bark_treasure',targetId:s.treasure.id};reason='treasure';}
      else if(distP>14){intent={action:'teleport_catchup',targetId:null};reason='far';}
      else if(distP>2.5){intent={action:'follow',targetId:null};reason='follow';}
      else{intent={action:s.inCombat?'guard':'idle',targetId:null};reason=s.inCombat?'guard':'idle';}
      if(s.inCombat&&s.player.alive&&s.dog.hp>0)newAffection=Math.min(1,newAffection+0.0001);
      const newRevision=st.revision+1;
      const result={ok:true,intent,reason,affection:+newAffection.toFixed(6),revision:newRevision,sideEffect:true,verified:false,applied:false};
      const newDiscDigest=discoveryAdd!==null?sha256(st.discDigest+discoveryAdd):st.discDigest;
      const newDiscCount=st.discoveries.size+(discoveryAdd!==null?1:0);
      const chain=sha256(st.lastChain+sig+canon(result)+newDiscDigest);
      const receiptJsonLen=jsonLen({tick:s.tick,sig,result,chain,discDigest:newDiscDigest,discCount:newDiscCount});
      // 축출 시 checkpoint가 축출 receipt 경계를 보존한다.
      let evictTick=null,evictRec=null,newCheckpoint=st.checkpoint;
      if(st.receipts.size>=CAP){
        const first=st.receipts.entries().next().value;evictTick=first[0];evictRec=first[1];
        newCheckpoint={revision:evictRec.result.revision,chain:evictRec.chain,discDigest:evictRec.discDigest,discCount:evictRec.discCount};
      }
      // 증분 크기 계측: 전체 snapshot deep copy/직렬화 없이 O(1) delta만 계산한다.
      let projected=st.bytes
        +(jsonLen(newAffection)-jsonLen(st.affection))
        +(jsonLen(s.tick)-jsonLen(st.lastTick))
        +(jsonLen(newRevision)-jsonLen(st.revision))
        +(jsonLen(newBarkCd)-jsonLen(st.barkCd))
        +(jsonLen(newStayUntil)-jsonLen(st.stayUntil))
        +(discoveryAdd!==null?jsonLen(discoveryAdd)+(st.discoveries.size>0?1:0):0)
        +receiptJsonLen+(st.receipts.size>0?1:0)
        +(evictRec!==null?-(evictRec.jsonLen+1)+(jsonLen(newCheckpoint)-jsonLen(st.checkpoint)):0);
      if(projected>SNAPSHOT_MAX)return{ok:false,reason:'SNAPSHOT_TOO_LARGE'};
      // commit (여기부터 실패 경로 없음)
      st.affection=newAffection;st.lastTick=s.tick;st.revision=newRevision;
      st.barkCd=newBarkCd;st.stayUntil=newStayUntil;
      if(discoveryAdd!==null)st.discoveries.add(discoveryAdd);
      if(evictRec!==null){st.receipts.delete(evictTick);st.checkpoint=newCheckpoint;}
      st.receipts.set(s.tick,{sig,result,chain,discDigest:newDiscDigest,discCount:newDiscCount,jsonLen:receiptJsonLen});
      st.discDigest=newDiscDigest;st.lastChain=chain;st.bytes=projected;
      return deepFreeze(deepCopy(result));
    }finally{busy=false;}
  }
  function serialize(){
    if(disposed)return{ok:false,reason:'DISPOSED'};
    if(busy)return{ok:false,reason:'REENTRANT'};
    const snapOut=deepFreeze(snapshotObject());
    const actual=JSON.stringify(snapOut).length;
    if(actual>SNAPSHOT_MAX)return{ok:false,reason:'SNAPSHOT_TOO_LARGE'};
    st.bytes=actual; // 증분 계측과 실측 동기화(serialize는 tick 경로가 아님)
    // anchor는 host가 snapshot과 분리된 권위 저장소에 보관해야 한다(정책 ⑦).
    return{ok:true,snapshot:snapOut,anchor:deepFreeze(anchorOf(snapOut))};
  }
  function restore(raw,expected){
    if(disposed)return{ok:false,reason:'DISPOSED'};
    if(busy)return{ok:false,reason:'REENTRANT'};
    busy=true;const g=gen;
    try{
      let s,e;try{s=snap(raw);e=snap(expected);}catch{return{ok:false,reason:'INVALID_SNAPSHOT'};}
      if(g!==gen||disposed)return{ok:false,reason:'DISPOSED'};
      if(!validateSnapshot(s))return{ok:false,reason:'INVALID_SNAPSHOT'};
      if(s.revision===0){
        if(!exactKeys(e,['revision'])||e.revision!==0)return{ok:false,reason:'REVISION_MISMATCH'};
      }else{
        // revision>0은 host 권위 anchor 필수. 무키 digest만으로는 권위가 되지 않는다.
        if(exactKeys(e,['revision'])&&e.revision===s.revision)return{ok:false,reason:'ANCHOR_REQUIRED'};
        if(!exactKeys(e,['revision','anchor'])||e.revision!==s.revision)return{ok:false,reason:'REVISION_MISMATCH'};
        const a=e.anchor;
        if(!exactKeys(a,['chain','discDigest','checkpointChain','checkpointDiscDigest','snapshotDigest']))return{ok:false,reason:'ANCHOR_MISMATCH'};
        const want=anchorOf(s);
        if(a.chain!==want.chain||a.discDigest!==want.discDigest||a.checkpointChain!==want.checkpointChain||
           a.checkpointDiscDigest!==want.checkpointDiscDigest||a.snapshotDigest!==want.snapshotDigest)
          return{ok:false,reason:'ANCHOR_MISMATCH'};
      }
      if(s.revision<st.revision)return{ok:false,reason:'REVISION_ROLLBACK'};
      if(s.revision===st.revision&&st.revision>0&&canon(s)!==canon(snapshotObject()))return{ok:false,reason:'REVISION_CONFLICT'};
      if(g!==gen||disposed)return{ok:false,reason:'DISPOSED'};
      const rec=new Map(s.receipts.map(r=>[r.tick,{sig:r.sig,result:deepCopy(r.result),chain:r.chain,
        discDigest:r.discDigest,discCount:r.discCount,jsonLen:JSON.stringify(r).length}]));
      const last=s.receipts[s.receipts.length-1];
      st={affection:s.affection,lastTick:s.lastTick,revision:s.revision,barkCd:s.barkCd,stayUntil:s.stayUntil,
        discoveries:new Set(s.discoveries),receipts:rec,checkpoint:{...s.checkpoint},
        discDigest:last?last.discDigest:s.checkpoint.discDigest,
        lastChain:last?last.chain:s.checkpoint.chain,
        bytes:JSON.stringify(s).length};
      return{ok:true,revision:st.revision,verified:false,applied:false,
        authorityVerified:false,anchorChecked:s.revision>0};
    }finally{busy=false;}
  }
  return Object.freeze({update,serialize,restore,
    dispose(){if(disposed)return{ok:true,already:true};disposed=true;gen++;st.discoveries.clear();st.receipts.clear();return{ok:true};}});
}
