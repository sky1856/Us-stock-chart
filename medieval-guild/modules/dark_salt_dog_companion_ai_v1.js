// dark_salt_dog_companion_ai_v1 — 동행 강아지 경량 의도 AI (순수 로직, import 0)
// host가 이동/애니메이션/사운드를 실행한다. verified/applied=false.
export const MODULE_ID='dark_salt_dog_companion_ai_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'lifecycle',deps:Object.freeze([])});
const CAP=512, MAXD=1000;
const isPlain=v=>{if(!v||typeof v!=='object'||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);return p===Object.prototype||p===null;};
function snap(v,depth=0){
  if(depth>6)throw 0;
  if(v===null||typeof v==='string'||typeof v==='boolean')return v;
  if(typeof v==='number'){if(!Number.isFinite(v))throw 0;return v;}
  if(Array.isArray(v)){if(v.length>512)throw 0;const o=[];for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!('value'in d))throw 0;o.push(snap(d.value,depth+1));}return o;}
  if(isPlain(v)){const o={};for(const k of Object.keys(v)){if(k==='__proto__'||k==='constructor'||k==='prototype')throw 0;const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!('value'in d))throw 0;o[k]=snap(d.value,depth+1);}return o;}
  throw 0;
}
const canon=v=>JSON.stringify(v,(k,val)=>isPlain(val)?Object.fromEntries(Object.keys(val).sort().map(x=>[x,val[x]])):val);
const num=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
const idOk=v=>typeof v==='string'&&v.length>=1&&v.length<=64&&!/[\u0000-\u001f]/.test(v);
function validateTick(s){
  if(!isPlain(s))return false;
  if(!Number.isSafeInteger(s.tick)||s.tick<0||s.tick>1e12)return false;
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
export function createDogCompanionAI(){
  let disposed=false,busy=false,gen=0;
  let st={affection:0.3,lastTick:-1,revision:0,barkCd:0,stayUntil:-1,found:new Set(),receipts:new Map()};
  const reg=(tick,key,result)=>{st.receipts.set(tick,{key,result:JSON.parse(JSON.stringify(result))});while(st.receipts.size>CAP)st.receipts.delete(st.receipts.keys().next().value);};
  function update(raw){
    if(disposed)return{ok:false,reason:'DISPOSED'};
    if(busy)return{ok:false,reason:'REENTRANT'};
    busy=true;const g=gen;
    try{
      let s;try{s=snap(raw);}catch{return{ok:false,reason:'INVALID_INPUT'};}
      if(g!==gen||disposed)return{ok:false,reason:'DISPOSED'};
      if(!validateTick(s))return{ok:false,reason:'INVALID_INPUT'};
      const key=canon(s);
      const prev=st.receipts.get(s.tick);
      if(prev)return prev.key===key?{...JSON.parse(JSON.stringify(prev.result)),replay:true}:{ok:false,reason:'TICK_CONFLICT'};
      if(s.tick<=st.lastTick)return{ok:false,reason:'TICK_REGRESSION'};
      // decide (priority: dead/flee > command > treasure bark > follow/idle)
      const dx=s.player.x-s.dog.x,dz=s.player.z-s.dog.z,distP=Math.hypot(dx,dz);
      let intent,reason;
      const threat=s.threats.filter(t=>t.alive).map(t=>({t,d:Math.hypot(t.x-s.dog.x,t.z-s.dog.z)})).sort((a,b)=>a.d-b.d)[0];
      if(!s.player.alive||s.dog.hp<=0){intent={action:'wait',targetId:null};reason='down';}
      else if(threat&&threat.d<6&&(s.dog.hp<0.35||threat.t.power>=3)&&!s.safeZone){intent={action:'flee_to_player',targetId:null};reason='danger';}
      else if(s.command==='stay'){st.stayUntil=s.tick+600;intent={action:'stay',targetId:null};reason='command';}
      else if(s.command==='come'){st.stayUntil=-1;intent={action:'come',targetId:null};reason='command';}
      else if(s.command==='pet'){st.affection=Math.min(1,st.affection+0.05);intent={action:'wag',targetId:null};reason='command';}
      else if(s.command==='fetch'&&s.treasure&&!s.treasure.hidden){intent={action:'fetch',targetId:s.treasure.id};reason='command';}
      else if(s.tick<=st.stayUntil&&s.command!=='come'){intent={action:'stay',targetId:null};reason='staying';}
      else if(s.treasure&&s.treasure.hidden&&!st.found.has(s.treasure.id)&&Math.hypot(s.treasure.x-s.dog.x,s.treasure.z-s.dog.z)<=12&&s.tick>=st.barkCd){
        st.found.add(s.treasure.id);while(st.found.size>CAP)st.found.delete(st.found.values().next().value);
        st.barkCd=s.tick+300;intent={action:'bark_treasure',targetId:s.treasure.id};reason='treasure';}
      else if(distP>14){intent={action:'teleport_catchup',targetId:null};reason='far';}
      else if(distP>2.5){intent={action:'follow',targetId:null};reason='follow';}
      else{intent={action:s.inCombat?'guard':'idle',targetId:null};reason=s.inCombat?'guard':'idle';}
      if(s.inCombat&&s.player.alive&&s.dog.hp>0)st.affection=Math.min(1,st.affection+0.0001);
      st.lastTick=s.tick;st.revision++;
      const result={ok:true,intent,reason,affection:+st.affection.toFixed(6),revision:st.revision,verified:false,applied:false};
      reg(s.tick,key,result);
      return result;
    }finally{busy=false;}
  }
  function serialize(){
    if(disposed)return{ok:false,reason:'DISPOSED'};
    if(busy)return{ok:false,reason:'REENTRANT'};
    const snapOut={v:1,affection:st.affection,lastTick:st.lastTick,revision:st.revision,barkCd:st.barkCd,stayUntil:st.stayUntil,found:[...st.found],receipts:[...st.receipts.entries()].map(([t,r])=>({tick:t,key:r.key,result:r.result}))};
    if(JSON.stringify(snapOut).length>200000)return{ok:false,reason:'SNAPSHOT_TOO_LARGE'};
    return{ok:true,snapshot:snapOut};
  }
  function restore(raw,expected){
    if(disposed)return{ok:false,reason:'DISPOSED'};
    if(busy)return{ok:false,reason:'REENTRANT'};
    busy=true;
    try{
      let s,e;try{s=snap(raw);e=snap(expected);}catch{return{ok:false,reason:'INVALID_SNAPSHOT'};}
      if(!isPlain(s)||s.v!==1||!num(s.affection,0,1)||!Number.isSafeInteger(s.lastTick)||s.lastTick<-1||!Number.isSafeInteger(s.revision)||s.revision<0||!Number.isSafeInteger(s.barkCd)||!Number.isSafeInteger(s.stayUntil))return{ok:false,reason:'INVALID_SNAPSHOT'};
      if(!Array.isArray(s.found)||s.found.length>CAP||!s.found.every(idOk)||new Set(s.found).size!==s.found.length)return{ok:false,reason:'INVALID_SNAPSHOT'};
      if(!Array.isArray(s.receipts)||s.receipts.length>CAP)return{ok:false,reason:'INVALID_SNAPSHOT'};
      const rec=new Map();
      for(const r of s.receipts){if(!isPlain(r)||!Number.isSafeInteger(r.tick)||typeof r.key!=='string'||r.key.length>4096||!isPlain(r.result)||r.result.ok!==true||rec.has(r.tick))return{ok:false,reason:'INVALID_SNAPSHOT'};rec.set(r.tick,{key:r.key,result:r.result});}
      if(!isPlain(e)||e.revision!==s.revision)return{ok:false,reason:'REVISION_MISMATCH'};
      if(s.revision<st.revision)return{ok:false,reason:'REVISION_ROLLBACK'};
      st={affection:s.affection,lastTick:s.lastTick,revision:s.revision,barkCd:s.barkCd,stayUntil:s.stayUntil,found:new Set(s.found),receipts:rec};
      return{ok:true,revision:st.revision,verified:false,applied:false};
    }finally{busy=false;}
  }
  return Object.freeze({update,serialize,restore,
    dispose(){if(disposed)return{ok:true,already:true};disposed=true;gen++;st.found.clear();st.receipts.clear();return{ok:true};}});
}
