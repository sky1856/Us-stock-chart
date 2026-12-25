// OOO8: 문틀 지형전 AI·어그로 규칙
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

export const CHOKEPOINT_CONFIG=Object.freeze({aggroRadiusM:6,maxAttackers:2,queueSpacingM:1.1});
export function planDoorwayAi(raw){
 const a=input(raw);
 if(!a||!finiteIn(a.doorwayWidthM,0.6,4)||!Array.isArray(a.enemies)||a.enemies.length>32)return fail('input-shape');
 const ids=new Set();
 for(const e of a.enemies){
  if(!e||!isId(e.id)||ids.has(e.id)||!finiteIn(e.distanceM,0,60)||typeof e.hasLineOfSight!=='boolean'||!finiteIn(e.hpPct,0,100))return fail('enemy-shape');
  ids.add(e.id);
 }
 const sorted=[...a.enemies].sort((x,y)=>x.distanceM-y.distanceM||x.id.localeCompare(y.id));
 let attackers=0,queue=0;
 const assignments=sorted.map(e=>{
  const aggro=e.hpPct>0&&(e.hasLineOfSight||e.distanceM<=CHOKEPOINT_CONFIG.aggroRadiusM);
  if(!aggro)return Object.freeze({enemyId:e.id,action:'idle',aggro:false,queueIndex:null});
  if(attackers<CHOKEPOINT_CONFIG.maxAttackers){attackers++;return Object.freeze({enemyId:e.id,action:'attack_through_doorway',aggro:true,queueIndex:null});}
  const q=queue++;return Object.freeze({enemyId:e.id,action:'hold_queue',aggro:true,queueIndex:q,holdOffsetM:Math.round((q+1)*CHOKEPOINT_CONFIG.queueSpacingM*10)/10});
 });
 return Object.freeze({ok:true,assignments:Object.freeze(assignments),attackerCount:attackers,queuedCount:queue});
}
