// OOO1: 타운 포탈 스크롤 상태머신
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

export const PORTAL_CONFIG=Object.freeze({channelMs:3000,cooldownMs:30000,townZone:'arden_town',townPoint:Object.freeze({zone:'arden_town',x:0,y:0,z:6}),allowedZones:Object.freeze(['dungeon','field','catacombs'])});
const validPoint=p=>p&&typeof p==='object'&&isId(p.zone)&&finiteIn(p.x,-500,500)&&finiteIn(p.y,-100,100)&&finiteIn(p.z,-500,500);
export function createPortalState(){return Object.freeze({phase:'idle',returnPoint:null,cooldownUntilMs:0,processedEventIds:Object.freeze([])});}
export function validatePortalState(raw){
 const s=input(raw);if(!s)return fail('state-shape');
 if(!['idle','channeling','in_town'].includes(s.phase))return fail('phase');
 if(!finiteIn(s.cooldownUntilMs,0,Number.MAX_SAFE_INTEGER))return fail('cooldown');
 if(!Array.isArray(s.processedEventIds)||s.processedEventIds.length>128||!s.processedEventIds.every(isId)||new Set(s.processedEventIds).size!==s.processedEventIds.length)return fail('processed');
 if(s.returnPoint!==null&&!validPoint(s.returnPoint))return fail('return-point');
 if(s.phase==='idle'&&s.returnPoint!==null)return fail('idle-return-point');
 if(s.phase!=='idle'&&!validPoint(s.returnPoint))return fail('missing-return-point');
 return Object.freeze({ok:true,state:s});
}
export function planUseScroll(raw){
 const a=input(raw);if(!a||!isId(a.eventId)||!finiteIn(a.nowMs,0,Number.MAX_SAFE_INTEGER)||!Number.isSafeInteger(a.scrolls)||a.scrolls<0||a.scrolls>999||typeof a.inCombat!=='boolean'||!validPoint(a.position))return fail('input-shape');
 const v=validatePortalState(a.state);if(!v.ok)return v;const s=v.state;
 if(s.processedEventIds.includes(a.eventId))return Object.freeze({ok:true,duplicate:true,scrolls:a.scrolls,nextState:s,channelMs:0});
 if(s.phase!=='idle')return fail('phase-not-idle');
 if(!PORTAL_CONFIG.allowedZones.includes(a.position.zone))return fail('zone-not-allowed');
 if(a.inCombat)return fail('in-combat');
 if(a.scrolls<1)return fail('no-scroll');
 if(a.nowMs<s.cooldownUntilMs)return fail('cooldown',{retryAfterMs:s.cooldownUntilMs-a.nowMs});
 if(s.processedEventIds.length>=128)return fail('save-capacity');
 const nextState=Object.freeze({phase:'channeling',returnPoint:Object.freeze({...a.position}),cooldownUntilMs:s.cooldownUntilMs,processedEventIds:Object.freeze([...s.processedEventIds,a.eventId])});
 return Object.freeze({ok:true,duplicate:false,scrolls:a.scrolls-1,channelMs:PORTAL_CONFIG.channelMs,nextState,atomicSave:Object.freeze(['portalState','scrolls'])});
}
export function planCompleteChannel(raw){
 const a=input(raw);if(!a)return fail('input-shape');const v=validatePortalState(a.state);if(!v.ok)return v;
 if(v.state.phase!=='channeling')return fail('not-channeling');
 const nextState=Object.freeze({...v.state,phase:'in_town'});
 return Object.freeze({ok:true,destination:PORTAL_CONFIG.townPoint,nextState});
}
export function planReturnPortal(raw){
 const a=input(raw);if(!a||!finiteIn(a.nowMs,0,Number.MAX_SAFE_INTEGER))return fail('input-shape');
 const v=validatePortalState(a.state);if(!v.ok)return v;
 if(v.state.phase!=='in_town')return fail('not-in-town');
 const destination=v.state.returnPoint;
 const nextState=Object.freeze({phase:'idle',returnPoint:null,cooldownUntilMs:a.nowMs+PORTAL_CONFIG.cooldownMs,processedEventIds:v.state.processedEventIds});
 return Object.freeze({ok:true,destination,nextState});
}
