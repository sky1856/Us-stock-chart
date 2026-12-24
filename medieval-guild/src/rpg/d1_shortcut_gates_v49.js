// OOO2: 던전 깊이 구역 숏컷 문
// 순수 로직/데이터 모듈. DOM·Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 미검증.

export const VERIFICATION_LEVELS=Object.freeze({module:'module-qa',integration:'unverified',device:'unverified'});
const fail=(reason,extra={})=>Object.freeze({ok:false,reason,...extra});
function snap(v,d=0,seen=new Set()){
 if(v===null||typeof v==='string'||typeof v==='boolean')return v;
 if(typeof v==='number')return Number.isFinite(v)?v:undefined;
 if(typeof v!=='object'||d>8||seen.has(v))return undefined;
 seen.add(v);
 if(Array.isArray(v)){
  if(Object.keys(v).length!==v.length)return undefined;
  const out=[];
  for(let i=0;i<v.length;i++){const desc=Object.getOwnPropertyDescriptor(v,i);if(!desc||!('value'in desc))return undefined;const s=snap(desc.value,d+1,seen);if(s===undefined)return undefined;out.push(s);}
  seen.delete(v);return out;
 }
 const proto=Object.getPrototypeOf(v);if(proto!==Object.prototype&&proto!==null)return undefined;
 const out={};
 for(const k of Object.keys(v)){
  if(['__proto__','constructor','prototype'].includes(k))return undefined;
  const desc=Object.getOwnPropertyDescriptor(v,k);if(!desc||!('value'in desc))return undefined;
  const s=snap(desc.value,d+1,seen);if(s===undefined)return undefined;out[k]=s;
 }
 seen.delete(v);return out;
}
const input=v=>{const s=snap(v);return s&&typeof s==='object'&&!Array.isArray(s)?s:null;};
const isId=v=>typeof v==='string'&&/^[A-Za-z0-9:_-]{1,80}$/.test(v);
const isKo=v=>typeof v==='string'&&/[가-힣]/.test(v)&&v.length<=80;
const finiteIn=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;
function ownReceipts(receipts,prefix,pattern){
 if(!Array.isArray(receipts)||receipts.length>1000)return null;
 const own=[];
 for(const r of receipts){if(typeof r!=='string'||r.length>120)return null;if(r.startsWith(prefix)){if(!pattern.test(r))return null;own.push(r);}}
 return own;
}

export const SHORTCUT_GATES=Object.freeze([
 Object.freeze({id:'catacombs_gate',labelKo:'카타콤 직통문',depth:1,from:'arden_town',to:'catacombs'}),
 Object.freeze({id:'blood_corridor_gate',labelKo:'피의 회랑 직통문',depth:2,from:'arden_town',to:'blood_corridor'}),
 Object.freeze({id:'abyss_gate',labelKo:'심연 입구 직통문',depth:3,from:'arden_town',to:'abyss_entrance'}),
]);
export function validateCatalog(raw=SHORTCUT_GATES){
 const c=snap(raw);if(!Array.isArray(c)||c.length!==3)return fail('catalog-shape');
 const ids=new Set();
 for(const [i,g] of c.entries()){const exp=SHORTCUT_GATES[i];if(!g||g.id!==exp.id||g.from!==exp.from||g.to!==exp.to||g.depth!==exp.depth||!isKo(g.labelKo))return fail('catalog-entry');if(ids.has(g.id))return fail('duplicate');ids.add(g.id);}
 return Object.freeze({ok:true,count:3});
}
export const getGate=id=>SHORTCUT_GATES.find(g=>g.id===id)||null;
export function planUnlockGate(raw){
 const a=input(raw);if(!a||!getGate(a.gateId)||!['town','dungeon'].includes(a.side)||!Array.isArray(a.unlockedGateIds)||a.unlockedGateIds.length>16||!a.unlockedGateIds.every(x=>getGate(x)))return fail('input-shape');
 const own=ownReceipts(a.receipts,'gate_unlock:',/^gate_unlock:[a-z_]+$/);if(!own)return fail('receipt-shape');
 const receipt='gate_unlock:'+a.gateId;
 if(a.unlockedGateIds.includes(a.gateId)||own.includes(receipt))return Object.freeze({ok:true,duplicate:true,unlockedGateIds:Object.freeze([...new Set(a.unlockedGateIds)]),receipt});
 if(a.side!=='dungeon')return fail('unlock-from-dungeon-side');
 return Object.freeze({ok:true,duplicate:false,unlockedGateIds:Object.freeze([...a.unlockedGateIds,a.gateId]),receipt,nextReceipts:Object.freeze([...a.receipts,receipt]),atomicSave:Object.freeze(['unlockedGateIds','receipts'])});
}
export function planGateTravel(raw){
 const a=input(raw);const g=a&&getGate(a.gateId);
 if(!g||!Array.isArray(a.unlockedGateIds)||!a.unlockedGateIds.every(x=>getGate(x)))return fail('input-shape');
 if(!a.unlockedGateIds.includes(g.id))return fail('gate-locked');
 const valid=(a.from===g.from&&a.to===g.to)||(a.from===g.to&&a.to===g.from);
 if(!valid)return fail('route-mismatch');
 return Object.freeze({ok:true,gateId:g.id,from:a.from,to:a.to,bidirectional:true});
}
