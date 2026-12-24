// OOO4: 가방·마을·필드 3D 장비 동기화 계약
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

export const EQUIP_SLOTS=Object.freeze(['weapon','shield','helm','armor','gloves','boots','ring','amulet']);
export const SYNC_TARGETS=Object.freeze(['bag3d','town3d','field3d']);
export const CLASSES=Object.freeze(['warrior','mage','rogue','ranger']);
const validEquipped=e=>e&&typeof e==='object'&&Object.keys(e).every(k=>EQUIP_SLOTS.includes(k))&&Object.values(e).every(v=>v===null||isId(v));
export function planEquipSync(raw){
 const a=input(raw);
 if(!a||!isId(a.eventId)||!CLASSES.includes(a.classId)||!isId(a.itemId)||!Number.isSafeInteger(a.appearanceVersion)||a.appearanceVersion<0||a.appearanceVersion>=Number.MAX_SAFE_INTEGER||!Array.isArray(a.processedEventIds)||a.processedEventIds.length>128||!a.processedEventIds.every(isId)||!validEquipped(a.equipped))return fail('input-shape');
 if(a.processedEventIds.includes(a.eventId))return Object.freeze({ok:true,duplicate:true,appearanceVersion:a.appearanceVersion,nextEquipped:a.equipped,syncTargets:SYNC_TARGETS});
 if(a.processedEventIds.length>=128)return fail('save-capacity');
 if(a.slot==='cape'){
  if(a.itemSlot!=='cape')return fail('slot-mismatch');
  return Object.freeze({ok:true,duplicate:false,cosmeticOnly:true,savedSlot:false,appearanceVersion:a.appearanceVersion+1,nextEquipped:a.equipped,syncTargets:SYNC_TARGETS,nextProcessedEventIds:Object.freeze([...a.processedEventIds,a.eventId])});
 }
 if(!EQUIP_SLOTS.includes(a.slot)||a.itemSlot!==a.slot)return fail('slot-mismatch');
 const nextEquipped=Object.freeze({...a.equipped,[a.slot]:a.itemId});
 return Object.freeze({ok:true,duplicate:false,cosmeticOnly:false,savedSlot:true,appearanceVersion:a.appearanceVersion+1,nextEquipped,syncTargets:SYNC_TARGETS,nextProcessedEventIds:Object.freeze([...a.processedEventIds,a.eventId]),atomicSave:Object.freeze(['equipped','appearanceVersion','processedEventIds'])});
}
export function planUnequipSync(raw){
 const a=input(raw);
 if(!a||!isId(a.eventId)||!EQUIP_SLOTS.includes(a.slot)||!Number.isSafeInteger(a.appearanceVersion)||a.appearanceVersion<0||!Array.isArray(a.processedEventIds)||!a.processedEventIds.every(isId)||!validEquipped(a.equipped))return fail('input-shape');
 if(a.processedEventIds.includes(a.eventId))return Object.freeze({ok:true,duplicate:true,appearanceVersion:a.appearanceVersion,nextEquipped:a.equipped,syncTargets:SYNC_TARGETS});
 const nextEquipped=Object.freeze({...a.equipped,[a.slot]:null});
 return Object.freeze({ok:true,duplicate:false,appearanceVersion:a.appearanceVersion+1,nextEquipped,syncTargets:SYNC_TARGETS,nextProcessedEventIds:Object.freeze([...a.processedEventIds,a.eventId])});
}
