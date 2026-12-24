// OOO3: 부처 기습 엘리트 보스 조우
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

export const AMBUSH_BOSS=Object.freeze({id:'butcher',labelKo:'부처',titleKo:'어둠 속의 도살자',level:8,hp:1450,damage:38,warningCutscene:false,linesKo:Object.freeze(['신선한 고기다!','문은 닫혔다. 도망칠 곳은 없어.','뼈까지 발라주마!'])});
export const AMBUSH_DROPS=Object.freeze([
 Object.freeze({itemId:'butcher_cleaver',labelKo:'부처의 식칼',chancePct:12}),
 Object.freeze({itemId:'bloodied_apron',labelKo:'피 묻은 앞치마',chancePct:28}),
 Object.freeze({itemId:'rare_meat',labelKo:'희귀한 고기',chancePct:60}),
]);
export function validateAmbushCatalog(){
 if(AMBUSH_DROPS.reduce((s,d)=>s+d.chancePct,0)!==100)return fail('drop-sum');
 if(!AMBUSH_BOSS.linesKo.every(isKo))return fail('lines');
 return Object.freeze({ok:true,dropTotalPct:100});
}
export function planAmbushTrigger(raw){
 const a=input(raw);if(!a||!isId(a.runId)||!isId(a.roomId)||!Array.isArray(a.triggeredRunIds)||a.triggeredRunIds.length>128||!a.triggeredRunIds.every(isId)||!Number.isSafeInteger(a.partyLevel)||a.partyLevel<1||a.partyLevel>99)return fail('input-shape');
 if(a.triggeredRunIds.includes(a.runId))return Object.freeze({ok:true,duplicate:true,spawn:false});
 if(a.triggeredRunIds.length>=128)return fail('save-capacity');
 return Object.freeze({ok:true,duplicate:false,spawn:true,boss:AMBUSH_BOSS,warningCutscene:false,doorLocks:true,nextTriggeredRunIds:Object.freeze([...a.triggeredRunIds,a.runId])});
}
export function planAmbushReward(raw){
 const a=input(raw);if(!a||!isId(a.runId)||!Array.isArray(a.records)||a.records.length>1000||!a.records.every(x=>typeof x==='string'&&x.length<=120)||!finiteIn(a.rngValue,0,0.999999))return fail('input-shape');
 const own=ownReceipts(a.receipts,'ambush_reward:',/^ambush_reward:[A-Za-z0-9:_-]+$/);if(!own)return fail('receipt-shape');
 const receipt='ambush_reward:'+a.runId;
 if(own.includes(receipt))return Object.freeze({ok:true,duplicate:true,silver:0,xp:0,itemId:null,receipt,grantsRecord:null});
 if(!a.records.includes('ambush_defeat:butcher:'+a.runId))return fail('defeat-record-missing',{silver:0,xp:0,grantsRecord:null});
 if(a.receipts.length>=1000)return fail('save-capacity',{silver:0,xp:0});
 let roll=a.rngValue*100,itemId=AMBUSH_DROPS.at(-1).itemId;
 for(const d of AMBUSH_DROPS){if(roll<d.chancePct){itemId=d.itemId;break;}roll-=d.chancePct;}
 return Object.freeze({ok:true,duplicate:false,silver:420,xp:650,itemId,receipt,nextReceipts:Object.freeze([...a.receipts,receipt]),grantsRecord:null,atomicSave:Object.freeze(['silver','xp','itemId','receipts'])});
}
